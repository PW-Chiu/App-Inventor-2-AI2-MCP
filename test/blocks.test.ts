import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeBlocks, encodeBlocks, environment, parseWorkspace, serializeWorkspace, topBlocks, type Json } from '../src/blocks.js';
import { BLOCKS, Catalog } from '../src/catalog.js';
import { parseDesign, serializeDesign, walkComponents } from '../src/design.js';
import type { Xml } from '../src/xml.js';

const root = path.join(import.meta.dirname, 'fixtures');
const fixtures = fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, 'Screen1.bky')));
const read = (d: string, f: string) => fs.readFileSync(path.join(root, d, f), 'utf8');

function load(dir: string) {
  const ws = parseWorkspace(read(dir, 'Screen1.bky'));
  const design = parseDesign(read(dir, 'Screen1.scm'));
  const components = new Map([...walkComponents(design.Properties)].map(({ component: c }) => [c.$Name, c.$Type]));
  return { ws, design, env: environment(ws, components, new Catalog()) };
}

/** Everything that affects behaviour; ids, layout and old spellings are ignored. */
function meaning(el: Xml): unknown {
  const { id, x, y, inline, xmlns, pinned, h, w, vertical_parameters, shape, ...attrs } = el.attrs;
  if (el.tag === 'mutation') attrs.is_generic ??= 'false';
  const children = el.children
    .filter((c) => !(c.tag === 'mutation' && c.children.every((k) => k.tag === 'eventparam') && !Object.keys(c.attrs).some((k) => k !== 'xmlns')))
    // Older files omit fields that repeat the mutation.
    .filter((c) => !['COMPONENT_SELECTOR', 'PROP'].includes(c.attrs.name ?? ''))
    .map(meaning).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
  return { tag: el.tag === 'title' ? 'field' : el.tag, attrs: Object.fromEntries(Object.entries(attrs).sort()), children, text: children.length ? '' : el.text.trim() };
}
const countRaw = (j: unknown): number => (JSON.stringify(j).match(/"xml":/g) ?? []).length;

describe('real App Inventor projects', () => {
  it.each(fixtures)('%s survives XML -> JSON -> XML', (dir) => {
    const { ws, env } = load(dir);
    const json = decodeBlocks(topBlocks(ws), env);
    const back = encodeBlocks(json as Json[], env);
    expect(back.map(meaning)).toEqual(topBlocks(ws).map(meaning));
    // moleMash predates block versions. Two setters in companion contradict themselves in the original file.
    expect(countRaw(json)).toBe({ moleMash: 5, companion: 2 }[dir] ?? 0);
  });

  it.each(fixtures)('%s: untouched files are rewritten without changes', (dir) => {
    const { ws, design } = load(dir);
    expect(parseWorkspace(serializeWorkspace(ws))).toEqual(ws);
    expect(parseDesign(serializeDesign(design))).toEqual(design);
  });

  it('reproduces current AI2 output byte for byte', () => {
    expect(serializeWorkspace(load('companion').ws)).toBe(read('companion', 'Screen1.bky').trim());
    expect(serializeDesign(load('companion').design)).toBe(read('companion', 'Screen1.scm').replaceAll('\r\n', '\n').trim());
  });
});

describe('notation', () => {
  const components = new Map([['Screen1', 'Form'], ['Button1', 'Button'], ['Label1', 'Label'], ['DB', 'TinyDB'], ['Clock1', 'Clock'], ['Canvas1', 'Canvas'], ['Ball1', 'Ball'], ['File1', 'File'], ['Picker1', 'FilePicker']]);
  const env = () => ({ ...environment(parseWorkspace(''), components, new Catalog()), globals: new Set(['tasks']) });
  const encode = (...nodes: Json[]) => encodeBlocks(nodes, env());
  const inClick = (...statements: Json[]): Json => ({ event: 'Button1.Click', do: statements });
  const strip = ({ id, ...rest }: Record<string, Json>) => rest;
  const roundTrip = (node: Json) => {
    const e = env();
    if ((node as any).procedure) e.procedures.set((node as any).procedure, { params: (node as any).params ?? [], returns: (node as any).returns !== undefined });
    return strip(decodeBlocks(encodeBlocks([node], e), e)[0]!);
  };

  it.each(Object.keys(BLOCKS))('round-trips %s with every field and input', (type) => {
    const info = BLOCKS[type]!;
    const fields = Object.fromEntries(Object.entries(info.fields).map(([n, f]) => [n, Array.isArray(f) ? f.at(-1)! : 'abc']));
    const inputs = Object.fromEntries(Object.entries(info.inputs).map(([n, c]) => [n, c === 'statements' ? [{ block: 'controls_break' }] : { var: 'global tasks' }]));
    const node: Json = { block: type, ...(Object.keys(fields).length && { fields }), ...(Object.keys(inputs).length && { inputs }),
      ...(info.repeat && { items: [{ var: 'global tasks' }, null, { var: 'global tasks' }] }) };
    if (/^(global_|lexical_|helpers_dropdown$|local_|controls_if$|procedures_(def|call)(no)?return$)/.test(type)) {
      expect(() => encode(node)).toThrow(/write .* as/);
    } else if (type === 'controls_do_then_return') {
      expect(roundTrip(node)).toEqual({ do: inputs.STM, return: inputs.VALUE });
    } else {
      expect(roundTrip(node)).toEqual(node);
    }
  });

  it.each<[string, Json]>([
    ['if / elseIf / else', inClick({ if: true, then: [{ block: 'controls_break' }], elseIf: [{ if: false, then: [] }], else: [] })],
    ['locals and text', inClick({ local: { a: 1, b: '中文 <&> "引號"' }, do: [{ setVar: 'a', to: { var: 'b' } }] })],
    ['multi-line text', inClick({ set: 'Label1.Text', to: 'one\ntwo' })],
    ['clock units', inClick({ set: 'Label1.Text', to: { call: 'Clock1.FormatDate', args: [{ call: 'Clock1.AddDays', args: [{ call: 'Clock1.Now' }, 1] }, 'yyyy'] } })],
    ['generic blocks', { anyEvent: 'Button.Click', do: [{ setAny: 'Button.Text', of: { var: 'component' }, to: { getAny: 'Button.Text', of: { component: 'Button1' } } }] }],
    ['procedures', { procedure: 'f', params: ['n'], returns: { do: [{ setVar: 'n', to: 1 }], return: { callProcedure: 'f', args: [{ var: 'n' }] } } }],
    ['anonymous procedures', inClick({ block: 'controls_eval_but_ignore', inputs: { VALUE: { block: 'procedures_defanonreturn', params: ['q'], inputs: { RETURN: { var: 'q' } } } } })],
    ['renamed event parameters', { event: 'Canvas1.TouchDown', params: ['left'], do: [{ set: 'Label1.Text', to: { var: 'left' } }, { set: 'Label1.Text', to: { var: 'y' } }] }],
    ['dropdowns', inClick({ set: 'Button1.Enabled', to: { call: 'File1.CopyFile', args: [{ option: 'FileScope.App' }, 'a', { option: 'FileScope.Shared' }, 'b'] } }, { call: 'Ball1.Bounce', args: [{ option: 'Direction.North' }] })],
    ['comments', inClick({ set: 'Label1.Text', to: 'x', comment: 'why' })],
  ])('round-trips %s', (_name, node) => expect(roundTrip(node)).toEqual(node));

  it('turns the name of a choice into a dropdown block', () => {
    expect(roundTrip(inClick({ set: 'Picker1.Action', to: 'PickDirectory' }, { set: 'Screen1.AlignHorizontal', to: 'Center' }, { set: 'Screen1.AlignHorizontal', to: '3' })))
      .toEqual(inClick({ set: 'Picker1.Action', to: { option: 'FileAction.PickDirectory' } }, { set: 'Screen1.AlignHorizontal', to: { option: 'HorizontalAlignment.Center' } }, { set: 'Screen1.AlignHorizontal', to: '3' }));
    expect(serializeWorkspace(encode(inClick({ set: 'Screen1.AlignVertical', to: 'Bottom' }))[0]!)).toMatch(/type="helpers_dropdown".*<mutation[^>]* key="VerticalAlignment">.*<field name="OPTION">Bottom</s);
  });

  it('marks event parameters the way AI2 does', () => {
    const xml = serializeWorkspace(encode({ event: 'Canvas1.TouchDown', do: [{ set: 'Label1.Text', to: { var: 'x' } }] })[0]!);
    expect(xml).toContain('<eventparam name="x"></eventparam>');
  });

  it.each<[string, Json, RegExp]>([
    ['unknown component', inClick({ set: 'Label9.Text', to: '' }), /no component named "Label9"/],
    ['unknown property', inClick({ set: 'Label1.Txt', to: '' }), /no property "Txt"/],
    ['unknown event', { event: 'Button1.Clicked', do: [] }, /no event "Clicked".*Click/],
    ['wrong argument count', inClick({ call: 'DB.StoreValue', args: ['a'] }), /takes 2 argument/],
    ['undefined variable', inClick({ setVar: 'nope', to: 1 }), /not defined here.*global tasks/],
    ['event parameter outside its event', inClick({ setVar: 'x', to: 1 }), /not defined here/],
    ['type mismatch', inClick({ if: 5, then: [] }), /accepts Boolean/],
    ['text in a number socket', inClick({ set: 'Label1.FontSize', to: 'big' }), /type mismatch/],
    ['statement as value', inClick({ set: 'Label1.Text', to: { call: 'DB.ClearAll' } }), /value is needed/],
    ['value as statement', inClick({ get: 'Label1.Text' }), /statement is needed/],
    ['bad dropdown', inClick({ if: { block: 'math_compare', fields: { OP: '>' }, inputs: {} }, then: [] }), /must be one of EQ/],
    ['unknown choice', inClick({ set: 'Picker1.Action', to: 'Donut' }), /choices: PickExistingFile, /],
    ['a number for a dropdown', inClick({ set: 'Picker1.Action', to: 4 }), /one of PickExistingFile/],
    ['unknown dropdown', inClick({ set: 'Picker1.Action', to: { option: 'File.X' } }), /no dropdown "File".*FileAction/],
    ['choice of another dropdown', inClick({ set: 'Picker1.Action', to: { option: 'FileScope.App' } }), /accepts FileActionEnum/],
    ['misspelled key', inClick({ if: true, than: [] }), /unexpected key "than"/],
    ['XML entities', { xml: '<!DOCTYPE a [<!ENTITY b "c">]><block type="text"/>' }, /not allowed/],
  ])('rejects %s', (_name, node, message) => expect(() => encode(node)).toThrow(message));

  it('accepts numeric text in a number socket, like AI2', () => {
    expect(() => encode(inClick({ set: 'Label1.FontSize', to: '20' }))).not.toThrow();
  });
});
