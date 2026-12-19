// Builds src/data/yail.json from an appinventor-sources checkout: App Inventor's own
// code generators, which turn blocks into YAIL, the language the AI Companion runs.
// Usage: node scripts/generate-yail.mjs <path to an appinventor-sources checkout>
//
// The generators are copied unchanged and run by src/yail.ts. Next to them we keep what
// they need from the components: dropdown values and the methods that wait for a result.
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
if (!root) throw new Error('Usage: node scripts/generate-yail.mjs <appinventor-sources>');
const editor = path.join(root, 'appinventor/blocklyeditor/src/generators');
const java = path.join(root, 'appinventor/components/src/com/google/appinventor/components');
const catalog = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../src/data/components.json'), 'utf8')).components;
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

const FILES = ['colors', 'componentblock', 'control', 'dictionaries', 'helpers', 'lists', 'logic', 'math', 'matrices', 'procedures', 'text', 'variables'];
const sources = { yail: read(path.join(editor, 'yail.js')) };
for (const f of FILES) sources[f] = read(path.join(editor, 'yail', f + '.js'));

const uncommented = (src) => src.replace(/("(?:[^"\\\n]|\\.)*")|\/\*[\s\S]*?\*\/|\/\/.*/g, (_, text) => text ?? '');

// Dropdowns: enum -> its Java class, the type of its values and every choice with its value.
const optionLists = {};
for (const file of fs.readdirSync(path.join(java, 'common')).filter((f) => f.endsWith('.java'))) {
  const m = /enum\s+(\w+)\s+implements\s+OptionList<(\w+)>\s*\{([^;]*);/.exec(uncommented(read(path.join(java, 'common', file))));
  if (!m) continue;
  // A choice without a value in brackets stands for its own name.
  const options = [...m[3].matchAll(/(?:@\w+(?:\([^)]*\))?\s*)*([A-Z]\w*)\s*(?:\(\s*("(?:[^"\\]|\\.)*"|[^,)]+)[^)]*\))?\s*(?:,|$)/g)]
    .map(([, name, value = JSON.stringify(name)]) => ({ name, value: value.startsWith('"') ? JSON.parse(value) : value.trim() }));
  optionLists[m[1]] = { className: `com.google.appinventor.components.common.${m[1]}`, underlyingType: `java.lang.${m[2]}`, options };
}

// The YAIL type of a Java parameter, as App Inventor's ComponentProcessor names it.
function javaToYail(type, annotations) {
  const options = /@Options\((\w+)\.class\)/.exec(annotations)?.[1];
  if (optionLists[type]) return `com.google.appinventor.components.common.${type}Enum`;
  if (/^(int|long|short|byte|float|double)$/.test(type)) return 'number';
  if (type === 'boolean') return 'boolean';
  if (type === 'String') return 'text';
  if (type === 'YailList' || /^(List|Collection|ArrayList)\b/.test(type) || type.endsWith('[]')) return 'list';
  if (type === 'YailDictionary') return 'dictionary';
  if (type === 'Calendar') return 'InstantInTime';
  if (type === 'Object') return 'any';
  if (/^[A-Z]/.test(type) && !options) return 'component';
  return 'any';
}

// Methods with a Continuation parameter wait for their result: the Companion calls them differently.
const classes = {};
for (const file of fs.readdirSync(path.join(java, 'runtime')).filter((f) => f.endsWith('.java'))) {
  const name = file.slice(0, -5);
  const src = uncommented(read(path.join(java, 'runtime', file)));
  const parent = new RegExp(`(?:class|interface)\\s+${name}(?:<[^{]*?>)?\\s+extends\\s+(\\w+)`).exec(src)?.[1];
  const waiting = [...src.matchAll(/public\s+(?:abstract\s+)?void\s+([A-Z]\w*)\s*\(([^)]*)\)/g)]
    .filter((m) => /\bContinuation</.test(m[2])).map((m) => m[1]);
  // Designer properties marked alwaysSend reach the Companion even when they keep their default.
  // Designer properties whose blocks are hidden still go with the type of their setter.
  const always = {};
  const types = {};
  for (const m of src.matchAll(/@DesignerProperty\s*\(([^)]*)\)/g)) {
    const rest = src.slice(m.index);
    const setter = /public\s+(?:abstract\s+)?void\s+([A-Z]\w*)\s*\(\s*((?:@\w+(?:\([^)]*\))?\s+)*)(?:final\s+)?([\w.<>]+)\s+\w+\s*\)/.exec(rest);
    if (!setter) continue;
    if (/@SimpleProperty\b/.test(rest.slice(0, setter.index))) types[setter[1]] = javaToYail(setter[3], setter[2]);
    if (/alwaysSend\s*=\s*true/.test(m[1])) always[setter[1]] = /defaultValue\s*=\s*"((?:[^"\\]|\\.)*)"/.exec(m[1])?.[1] ?? '';
  }
  // Hidden properties without a designer entry, such as Row and Column of components in a table.
  for (const m of src.matchAll(/@SimpleProperty\b[^)]*userVisible\s*=\s*false[^)]*\)/g)) {
    const setter = /^[^;{]*?public\s+(?:abstract\s+|synchronized\s+)*void\s+([A-Z]\w*)\s*\(\s*((?:@\w+(?:\([^)]*\))?\s+)*)(?:final\s+)?([\w.<>]+)\s+\w+\s*\)/.exec(src.slice(m.index + m[0].length));
    if (setter) types[setter[1]] ??= javaToYail(setter[3], setter[2]);
  }
  // Events and methods, also those whose blocks are hidden, which the reference docs leave out.
  const events = {};
  const methods = {};
  for (const m of src.matchAll(/@Simple(Event|Function)\b/g)) {
    const sig = /public\s+(?:abstract\s+|synchronized\s+|final\s+)*([\w.<>[\], ]+?)\s+([A-Z]\w*)\s*\(((?:[^()]|\([^()]*\))*)\)/.exec(src.slice(m.index));
    if (!sig) continue;
    const params = sig[3].split(/,(?![^<]*>)/).map((p) => p.trim()).filter(Boolean).map((p) => {
      const words = p.replace(/@\w+(?:\([^)]*\))?\s*/g, (a) => (a.startsWith('@Options') ? a : '')).replace(/\bfinal\s+/, '').trim();
      const options = /^@Options\(\w+\.class\)\s*/.exec(words)?.[0] ?? '';
      const rest = words.slice(options.length).trim();
      const name = /(\w+)$/.exec(rest)[1];
      const java = rest.slice(0, -name.length).trim();
      return { name, type: javaToYail(java, options), java };
    }).filter((p) => !/\bContinuation\b/.test(p.java)).map(({ name, type }) => ({ name, type }));
    if (m[1] === 'Event') events[sig[2]] = params;
    else methods[sig[2]] = { params, ...(sig[1] !== 'void' && { returns: javaToYail(sig[1], '') }) };
  }
  classes[name] = { parent, waiting, always, types, events, methods };
}
const continuations = {};
const alwaysSend = {};
const designerTypes = {};
const members = {};
for (const name of Object.keys(classes)) {
  const all = new Set();
  const always = {};
  const types = {};
  const events = {};
  const methods = {};
  for (let c = name; c && classes[c]; c = classes[c].parent) {
    for (const [e, v] of Object.entries(classes[c].events)) events[e] ??= v;
    for (const [f, v] of Object.entries(classes[c].methods)) methods[f] ??= v;
    for (const w of classes[c].waiting) all.add(w);
    for (const [p, v] of Object.entries(classes[c].always)) always[p] ??= v;
    for (const [p, v] of Object.entries(classes[c].types)) types[p] ??= v;
  }
  if (all.size) continuations[name] = [...all].sort();
  if (Object.keys(always).length) alwaysSend[name] = always;
  if (Object.keys(types).length) designerTypes[name] = types;
  // Only what the catalog, made from the reference docs, leaves out: the hidden ones.
  const known = catalog[name];
  const hidden = (all, listed = {}) => Object.fromEntries(Object.entries(all).filter(([k]) => !(k in listed)));
  const extra = { events: hidden(events, known?.events), methods: hidden(methods, known?.methods) };
  if (known && (Object.keys(extra.events).length || Object.keys(extra.methods).length)) members[name] = extra;
}

// Fields that a block sets in its init, which is what it has when the saved XML leaves them out.
const fieldDefaults = {};
const blocks = path.join(root, 'appinventor/blocklyeditor/src/blocks');
for (const file of fs.readdirSync(blocks).filter((f) => f.endsWith('.js'))) {
  const parts = read(path.join(blocks, file)).split(/(?=Blockly\.Blocks\[['"]\w+['"]\]\s*=)/);
  for (const part of parts) {
    const name = /^Blockly\.Blocks\[['"](\w+)['"]\]/.exec(part)?.[1];
    if (!name) continue;
    const fields = {};
    // A field made with a literal value, such as new Blockly.FieldColour('#ff0000'), 'COLOR' ...
    for (const m of part.matchAll(/new\s+(?:AI\.)?Blockly\.Field\w+\(\s*['"]([^'"]*)['"][^()]*\)\s*,\s*['"](\w+)['"]/g)) fields[m[2]] ??= m[1];
    // ... unless init sets another value afterwards.
    for (const m of part.matchAll(/\bthis\.setFieldValue\(\s*['"](\w+)['"]\s*,\s*['"](\w+)['"]\s*\)/g)) fields[m[2]] = m[1];
    if (Object.keys(fields).length) fieldDefaults[name] = fields;
  }
}

const out = path.join(import.meta.dirname, '../src/data/yail.json');
fs.writeFileSync(out, JSON.stringify({ sources, optionLists, continuations, alwaysSend, designerTypes, members, fieldDefaults }, null, 1) + '\n');
console.log(`${out}: ${Object.keys(sources).length} generators, ${Object.keys(optionLists).length} dropdowns, ${Object.keys(continuations).length} components with waiting methods`);
