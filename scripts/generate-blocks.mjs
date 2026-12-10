// Builds src/data/blocks.json from the official App Inventor block definitions.
// Usage: node scripts/generate-blocks.mjs <path to an appinventor-sources checkout>
//
// The definitions are only parsed, never executed. For every
// `Blockly.Blocks['type'] = { init: function () { ... } }` we read the builder
// calls in init() to learn input names, type checks, fields and dropdown values.
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'acorn';

const root = process.argv[2];
if (!root) throw new Error('Usage: node scripts/generate-blocks.mjs <appinventor-sources>');
const dir = path.join(root, 'appinventor/blocklyeditor/src/blocks');
const FILES = ['colors', 'control', 'dictionaries', 'helpers', 'lists', 'logic', 'math', 'matrices', 'procedures', 'text', 'lexical-variables'];
// Pieces of Blockly's mutator popups; they never appear in a saved project.
const POPUP_ONLY = /mutator|^(lists_add_items|lists_create_with|text_join)_item$|^controls_if_|^anon_proc_arg$/;

const ast = (f) => parse(fs.readFileSync(path.join(dir, f + '.js'), 'utf8'), { ecmaVersion: 'latest' });

function* walk(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) yield* walk(n); return; }
  if (typeof node.type !== 'string') return;
  yield node;
  for (const k of Object.keys(node)) if (k !== 'type') yield* walk(node[k]);
}
const str = (n) => (n?.type === 'Literal' && typeof n.value === 'string' ? n.value : undefined);
const key = (n) => (n.computed ? str(n.property) : n.property?.name);
const dotted = (n) => n?.type === 'Identifier' ? n.name : n?.type === 'ThisExpression' ? 'this'
  : n?.type === 'MemberExpression' ? `${dotted(n.object)}.${key(n)}` : '?';
const prop = (obj, name) => obj.properties.find((p) => (p.key?.name ?? p.key?.value) === name)?.value;

// Yail type -> Blockly connection checks.
const types = {};
for (const n of walk(ast('utilities'))) {
  if (n.type === 'AssignmentExpression' && dotted(n.left) === 'AI.BlockUtils.YailTypeToBlocklyTypeMap') {
    for (const t of n.right.properties) {
      const read = (dirName) => {
        const v = prop(t.value, dirName);
        return v.type === 'ArrayExpression' ? [...new Set(v.elements.map((e) => str(e)).filter(Boolean))] : null;
      };
      types[t.key.value ?? t.key.name] = { input: read('input'), output: read('output') };
    }
  }
}

const defs = new Map();      // block type -> { body, init }
const statics = new Map();   // "Blockly.Blocks.x.OPERATORS" -> node
for (const f of FILES) {
  for (const n of walk(ast(f))) {
    if (n.type !== 'AssignmentExpression' || n.left.type !== 'MemberExpression') continue;
    const name = dotted(n.left);
    statics.set(name, n.right);
    if (dotted(n.left.object) === 'Blockly.Blocks' && n.right.type === 'ObjectExpression') defs.set(key(n.left), n.right);
  }
}

/** Language-neutral values of a dropdown: the second item of each [label, value] pair. */
function dropdownValues(node, type, locals) {
  if (node?.type === 'CallExpression') node = node.callee;
  if (node?.type === 'Identifier') node = locals.get(node.name);
  if (node?.type === 'MemberExpression') {
    const name = dotted(node);
    const own = name.startsWith('this.') ? prop(defs.get(type), name.slice(5)) : undefined;
    node = own ?? statics.get(name) ?? statics.get(name.replace(/^this\./, `Blockly.Blocks.${type}.`));
    if (node && (node.type === 'MemberExpression')) return dropdownValues(node, type, locals);
  }
  const values = [];
  for (const n of walk(node)) {
    if (n.type === 'ArrayExpression' && n.elements.length === 2 && n.elements[0]?.type !== 'ArrayExpression' && str(n.elements[1]) !== undefined) {
      values.push(str(n.elements[1]));
    }
  }
  return values.length ? values : undefined;
}

/** Resolves YailTypeToBlocklyType("text", INPUT), or a local variable holding it. */
function checks(node, locals) {
  if (node?.type === 'Identifier') node = locals.get(node.name);
  if (node?.type === 'CallExpression') {
    const yail = str(node.arguments[0]);
    const direction = /OUTPUT$/.test(dotted(node.arguments[1])) ? 'output' : 'input';
    if (yail && types[yail]) return types[yail][direction];
  }
  return null;
}

const notes = [];
function describe(type) {
  const def = defs.get(type);
  let init = prop(def, 'init');
  if (init?.type === 'MemberExpression') init = statics.get(dotted(init));
  if (!init?.body) { notes.push(`${type}: no readable init()`); return undefined; }

  const locals = new Map();
  for (const n of walk(init)) {
    if (n.type === 'VariableDeclarator' && n.init) locals.set(n.id.name, n.init);
    if (n.type === 'AssignmentExpression' && dotted(n.left).startsWith('this.')) locals.set(dotted(n.left), n.right);
  }

  const out = { kind: 'top', output: null, inputs: {}, fields: {} };
  let repeat;
  const addField = (f, name) => {
    if (!name) return;
    f = locals.get(dotted(f)) ?? f;
    const cls = f?.type === 'NewExpression' ? dotted(f.callee) : '';
    if (!cls || /FieldLabel/.test(cls)) return; // plain labels are not saved
    const values = /Dropdown/.test(cls) ? dropdownValues(f.arguments[0], type, locals) : undefined;
    out.fields[name] = values ?? (/ParameterFlydown/.test(cls) ? 'variable' : 'text');
  };

  for (const n of walk(init.body)) {
    if (n.type === 'AssignmentExpression' && dotted(n.left) === 'this.repeatingInputName') repeat = str(n.right);
    if (n.type !== 'CallExpression' || n.callee.type !== 'MemberExpression') continue;
    const method = key(n.callee);
    const a = n.arguments;
    if (method === 'setOutput' && a[0]?.value === true) { out.kind = 'value'; out.output = checks(a[1], locals); }
    if (method === 'setPreviousStatement' && a[0]?.value === true && out.kind !== 'value') out.kind = 'statement';
    if (method === 'interpolateMsg') {
      for (const arg of a) {
        if (arg.type !== 'ArrayExpression') continue;
        const name = str(arg.elements[0]);
        const second = arg.elements[1];
        const resolved = second?.type === 'Identifier' ? locals.get(second.name) : second;
        if (resolved?.type === 'NewExpression') addField(resolved, name);
        else out.inputs[name] = checks(second, locals);
      }
    }
    if (/^append(Indented)?(Value|Statement)Input$/.test(method)) {
      const name = str(a[0]);
      if (name) out.inputs[name] ??= method.includes('Statement') ? 'statements' : null;
    }
    if (method === 'appendInputFromRegistry' && str(a[0]) === 'indented_input') out.inputs[str(a[1])] ??= null;
    if (method === 'appendField') addField(a[0], str(a[1]));
    if (method === 'setCheck') {
      // Follow the chain back to the append...Input('NAME') it belongs to.
      let o = n.callee.object;
      while (o?.type === 'CallExpression' && !/^append(Indented)?ValueInput$/.test(key(o.callee) ?? '')) o = o.callee.object;
      const name = o && str(o.arguments?.[0]);
      if (name) out.inputs[name] = checks(a[0], locals);
    }
  }

  if (repeat) {
    const isRepeat = (n) => /^logic_/.test(type) ? /^(A|B)$/.test(n) : n.startsWith(repeat) && /^\d+$/.test(n.slice(repeat.length));
    const names = Object.keys(out.inputs).filter(isRepeat);
    out.repeat = { prefix: repeat, check: names.length ? out.inputs[names[0]] : null };
    for (const n of names) delete out.inputs[n];
  }
  return out;
}

// Definitions that build themselves in helper functions we do not follow.
function patch(blocks) {
  blocks.logic_operation.fields.OP = ['AND', 'OR'];
  blocks.logic_or = structuredClone(blocks.logic_operation);
  Object.assign(blocks.helpers_dropdown, { kind: 'value', fields: { OPTION: 'text' } });
  for (const [type, name] of [['helpers_assets', 'ASSET'], ['helpers_provider', 'PROVIDER'],
    ['helpers_providermodel', 'PROVIDERMODEL'], ['helpers_screen_names', 'SCREEN']]) blocks[type].fields = { [name]: 'text' };
}

const blocks = {};
for (const type of [...defs.keys()].sort()) {
  if (POPUP_ONLY.test(type)) continue;
  const d = describe(type);
  if (d) blocks[type] = d;
}
patch(blocks);
fs.writeFileSync(new URL('../src/data/blocks.json', import.meta.url), JSON.stringify({ types, blocks }, null, 1) + '\n');
console.log(`${Object.keys(blocks).length} blocks written`);
for (const n of notes) console.log('note: ' + n);
