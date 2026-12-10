// Builds src/data/components.json from an appinventor-sources checkout.
// Usage: node scripts/generate-components.mjs <path to checkout> <release name>
//
// Names, types and access flags come from the reference docs, versions and
// designer properties from the Java annotations. Nothing is executed, and no
// documentation prose is copied.
import fs from 'node:fs';
import path from 'node:path';

const [root, release] = process.argv.slice(2);
if (!root || !release) throw new Error('Usage: node scripts/generate-components.mjs <appinventor-sources> <release>');
const docs = path.join(root, 'appinventor/docs/html/reference/components');
const java = path.join(root, 'appinventor/components/src/com/google/appinventor/components');

const ya = Object.fromEntries([...fs.readFileSync(path.join(java, 'common/YaVersion.java'), 'utf8')
  .matchAll(/static final int (\w+)\s*=\s*(\d+);/g)].map((m) => [m[1], Number(m[2])]));

// Dropdown lists: Java enum -> names of the choices, without the deprecated ones.
const uncommented = (src) => src.replace(/("(?:[^"\\\n]|\\.)*")|\/\*[\s\S]*?\*\/|\/\/.*/g, (_, text) => text ?? '');
const options = {};
for (const file of fs.readdirSync(path.join(java, 'common')).filter((f) => f.endsWith('.java'))) {
  const body = /enum\s+(\w+)\s+implements\s+OptionList<\w+>\s*\{([^;]*);/.exec(uncommented(fs.readFileSync(path.join(java, 'common', file), 'utf8')));
  if (body) options[body[1]] = [...body[2].matchAll(/((?:@\w+(?:\([^)]*\))?\s*)*)([A-Z]\w*)\s*(?:\((?:"[^"]*"|[^)"])*\))?\s*(?:,|$)/g)].filter((m) => !m[1].includes('@Deprecated')).map((m) => m[2]);
}
delete options.MapFeature; // The website does not offer it.

// Java class -> { version, parent, designer properties, dropdowns }
const classes = {};
for (const file of fs.readdirSync(path.join(java, 'runtime')).filter((f) => f.endsWith('.java'))) {
  const name = file.slice(0, -5);
  const src = fs.readFileSync(path.join(java, 'runtime', file), 'utf8');
  const parent = new RegExp(`(?:class|interface)\\s+${name}(?:<[^{]*?>)?\\s+extends\\s+(\\w+)`).exec(src)?.[1];
  const annotation = /@DesignerComponent\s*\(/.exec(src);
  const ver = annotation && /version\s*=\s*(?:YaVersion\.)?(\w+)/.exec(src.slice(annotation.index, annotation.index + 4000));
  const declaration = new RegExp(`(?:class|interface)\\s+${name}\\b[^{]*`).exec(src)?.[0] ?? '';
  const nonVisible = !!annotation && /nonVisible\s*=\s*true/.test(src.slice(annotation.index, src.indexOf(declaration)));
  const designer = {};
  // The annotated setter is the first `public void Name(` after @DesignerProperty.
  for (const m of src.matchAll(/@DesignerProperty\b/g)) {
    const rest = src.slice(m.index, m.index + 5000);
    const setter = /public\s+(?:abstract\s+)?void\s+([A-Z]\w*)\s*\(/.exec(rest);
    if (!setter) continue;
    const args = rest.slice(0, setter.index);
    const editor = /editorType\s*=\s*PropertyTypeConstants\s*\.\s*PROPERTY_TYPE_(\w+)/.exec(args)?.[1];
    designer[setter[1]] = editor ? editor.toLowerCase() : 'string';
  }
  // Member -> dropdown by parameter index; a setter's only parameter and a getter's result both describe the property.
  const choices = {};
  for (const m of uncommented(src).matchAll(/public\s+(?:abstract\s+)?(@Options\((\w+)\.class\)\s+)?[\w.<>]+\s+([A-Z]\w*)\s*\(((?:[^()]|\([^()]*\))*)\)/g)) {
    if (m[2]) (choices[m[3]] ??= {})[0] ??= m[2];
    m[4].split(/,(?![^<]*>)/).forEach((p, i) => { const o = /@Options\((\w+)\.class\)/.exec(p); if (o) (choices[m[3]] ??= {})[i] = o[1]; });
  }
  classes[name] = { version: ver && (ya[ver[1]] ?? Number(ver[1])), parent, designer, nonVisible, choices };
}
const designerOf = (name) => {
  const c = classes[name];
  return c ? { ...designerOf(c.parent), ...c.designer } : {};
};

const choicesOf = (name) => {
  const c = classes[name];
  return c ? { ...choicesOf(c.parent), ...c.choices } : {};
};
/** Adds the dropdown to a property or parameter. Types that are dropdowns themselves need nothing. */
const choose = (item, list) => (list && options[list] && !item.type.endsWith('Enum') ? { ...item, options: list } : item);

const params = (s) => [...s.matchAll(/<em class="([^"]*)">([^<]*)<\/em>/g)].map((m) => ({ name: m[2], type: yail(m[1]) }));
const yail = (cls) => {
  const c = cls.trim();
  return /^com google/.test(c) ? c.split(' ').find((w) => /Enum$/.test(w)) ?? 'any' : c.split(' ')[0];
};

const components = {}, skipped = [];
for (const file of fs.readdirSync(docs).filter((f) => f.endsWith('.html') && f !== 'index.html').sort()) {
  const sections = fs.readFileSync(path.join(docs, file), 'utf8').split(/<h2 id="/).slice(1);
  for (const section of sections) {
    const docName = section.slice(0, section.indexOf('"'));
    const type = docName === 'Screen' ? 'Form' : docName;
    if (!classes[type]?.version) { skipped.push(docName); continue; }
    const c = { version: classes[type].version, category: file.slice(0, -5),
      ...(classes[type].nonVisible && { nonVisible: true }), properties: {}, events: {}, methods: {} };
    const designer = designerOf(type);
    const choices = choicesOf(type);
    for (const m of section.matchAll(/<dt id="[^".]+\.(\w+)"(?: class="([^"]*)")?>([\s\S]*?)<\/dt>/g)) {
      const [, name, cls = '', body] = m;
      if (/^method\b/.test(cls)) {
        const returns = /returns (.+)$/.exec(cls)?.[1];
        c.methods[name] = { params: params(body).map((p, i) => choose(p, choices[name]?.[i])), ...(returns && { returns: yail(returns) }) };
      } else if (cls) {
        const flags = cls.split(' ');
        const designerOnly = flags.includes('do');
        c.properties[name] = {
          ...choose({ type: yail(cls) }, choices[name]?.[0]),
          ...(designerOnly || flags.includes('wo') ? {} : { get: true }),
          ...(designerOnly || flags.includes('ro') ? {} : { set: true }),
        };
      } else {
        c.events[name] = params(body).map((p, i) => choose(p, choices[name]?.[i]));
      }
    }
    for (const [name, editor] of Object.entries(designer)) {
      (c.properties[name] ??= { type: 'text' }).designer = editor;
    }
    // Width and Height have dedicated editors in the designer rather than an annotation.
    if (type !== 'Form') for (const n of ['Width', 'Height']) if (c.properties[n]) c.properties[n].designer = 'length';
    components[type] = c;
  }
}

const out = { release, yaVersion: ya.YOUNG_ANDROID_VERSION, blocksVersion: ya.BLOCKS_LANGUAGE_VERSION, options, components };
fs.writeFileSync(new URL('../src/data/components.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`${Object.keys(components).length} components, ya ${out.yaVersion}, blocks ${out.blocksVersion}`);
console.log('Annotated classes missing from docs: ' + Object.keys(classes).filter((n) => classes[n].version && !components[n]).join(', '));
console.log('Docs sections without a class: ' + skipped.join(', '));
