import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseWorkspace } from '../src/blocks.js';
import { Catalog } from '../src/catalog.js';
import { parseDesign, type ScreenDesign } from '../src/design.js';
import { chunks, forRepl, screenYail, yailString } from '../src/yail.js';

const fixture = (name: string, file: string) => fs.readFileSync(path.join(import.meta.dirname, 'fixtures', name, file), 'utf8');

const design = (components: object[], screen: Record<string, string> = {}): ScreenDesign => ({
  YaVersion: '233', Source: 'Form',
  Properties: { $Name: 'Screen1', $Type: 'Form', $Version: '31', Title: 'Screen1', Uuid: '0', ...screen, $Components: components } as never,
});
const blocks = (xml: string) => parseWorkspace(`<xml xmlns="https://developers.google.com/blockly/xml">${xml}</xml>`);
const label = { $Name: 'Label1', $Type: 'Label', $Version: '5', Uuid: '1', Text: 'Hi', TextColor: '&HFFFF0000', FontSize: '20' };
const button = { $Name: 'Button1', $Type: 'Button', $Version: '7', Uuid: '2', Text: 'Go' };
const event = (body: string, extra = '') => `<block type="component_event" id="ev"${extra}><mutation component_type="Button" is_generic="false" instance_name="Button1" event_name="Click"></mutation><field name="COMPONENT_SELECTOR">Button1</field><statement name="DO">${body}</statement></block>`;
const setText = (value: string) => `<block type="component_set_get" id="set"><mutation component_type="Label" set_or_get="set" property_name="Text" is_generic="false" instance_name="Label1"></mutation><field name="COMPONENT_SELECTOR">Label1</field><field name="PROP">Text</field><value name="VALUE">${value}</value></block>`;

describe('screenYail', () => {
  it('sets up the screen and its components the way the website does', () => {
    const y = screenYail('Screen1', design([label, button], { AccentColor: '&HFFFF4081', ActionBar: 'True' }), blocks(''), new Catalog());
    expect(y.components[0]).toBe('(clear-current-form)');
    expect(y.components[1]).toContain('(set-form-name "Screen1")');
    expect(y.components[3]).toBe('(init-runtime)');
    const code = y.components[2]!;
    // Colors become numbers, also for properties whose blocks are hidden.
    expect(code).toContain("(set-and-coerce-property! 'Label1 'TextColor #xFFFF0000 'number)");
    expect(code).toContain("(set-and-coerce-property! 'Screen1 'AccentColor #xFFFF4081 'number)");
    expect(code).toContain("(set-and-coerce-property! 'Screen1 'ActionBar #t 'boolean)");
    // Properties marked alwaysSend go even with their default.
    expect(code).toContain("(set-and-coerce-property! 'Screen1 'Sizing \"Responsive\" 'text)");
    expect(code).toContain('(add-component Screen1 com.google.appinventor.components.runtime.Button Button1');
    expect(code).not.toContain('Uuid');
    expect(y.initialize).toBe("(call-Initialize-of-components 'Screen1 'Label1 'Button1)");
  });

  it('renames Screen1 for other screens', () => {
    const d = design([]);
    d.Properties.$Name = 'Second';
    expect(screenYail('Second', d, blocks(''), new Catalog()).components[2]).toMatch(/^\(rename-component "Screen1" "Second"\)/);
  });

  it('sends event handlers, procedures and global variables, but not loose blocks', () => {
    const y = screenYail('Screen1', design([label, button]), blocks(
      event(setText('<block type="text" id="t"><field name="TEXT">你好 "x"</field></block>'))
      + '<block type="global_declaration" id="g"><field name="NAME">count</field><value name="VALUE"><block type="math_number" id="n"><field name="NUM">3</field></block></value></block>'
      + '<block type="math_number" id="loose"><field name="NUM">1</field></block>',
    ), new Catalog());
    expect(y.blocks.map((b) => b.id)).toEqual(['ev', 'g']);
    expect(y.blocks[0]!.code).toBe("(define-event Button1 Click()(set-this-form)\n    (set-and-coerce-property! 'Label1 'Text \"\\u4f60\\u597d \\\"x\\\"\" 'text))");
    expect(y.blocks[1]!.code).toBe('(def g$count 3)');
  });

  it('turns dropdowns into protected enum values', () => {
    const y = screenYail('Screen1', design([label, button]), blocks(event(
      '<block type="component_set_get" id="s"><mutation component_type="Label" set_or_get="set" property_name="TextAlignment" is_generic="false" instance_name="Label1"></mutation><field name="COMPONENT_SELECTOR">Label1</field><field name="PROP">TextAlignment</field>'
      + '<value name="VALUE"><block type="helpers_dropdown" id="d"><mutation key="TextAlignment"></mutation><field name="OPTION">Center</field></block></value></block>',
    )), new Catalog());
    expect(y.blocks[0]!.code).toContain('(protect-enum (static-field com.google.appinventor.components.common.TextAlignment "Center") 1)');
  });

  it('knows the way newer versions mark disabled blocks', () => {
    const xml = blocks(event('', ' disabled-reasons="MANUALLY_DISABLED"'));
    expect(screenYail('Screen1', design([button]), xml, new Catalog()).blocks[0]!.code).toContain('unregisterEventForDelegation');
  });

  it('turns color blocks into numbers', () => {
    const y = screenYail('Screen1', design([label, button]), blocks(event('<block type="component_set_get" id="s"><mutation component_type="Label" set_or_get="set" property_name="TextColor" is_generic="false" instance_name="Label1"></mutation><field name="COMPONENT_SELECTOR">Label1</field><field name="PROP">TextColor</field><value name="VALUE"><block type="color_red" id="c"><field name="COLOR">#ff0000</field></block></value></block>')), new Catalog());
    expect(y.blocks[0]!.code).toContain("'TextColor -65536 'number)");
  });

  it('uses the value a block starts with when a field is missing', () => {
    const y = screenYail('Screen1', design([label, button]), blocks(event(setText('<block type="math_round" id="r"><value name="NUM"><block type="math_number" id="n"><field name="NUM">2.5</field></block></value></block>'))), new Catalog());
    expect(y.blocks[0]!.code).toContain('yail-round');
  });

  it('removes a disabled event handler from the Companion', () => {
    const y = screenYail('Screen1', design([label, button]), blocks(event('', ' disabled="true"')), new Catalog());
    expect(y.blocks).toHaveLength(1);
    expect(y.blocks[0]!.code).toBe("(com.google.appinventor.components.runtime.EventDispatcher:unregisterEventForDelegation (SimpleForm:getActiveForm) 'Button1 'Click)\n");
  });

  it('calls methods that wait for their result in the blocking way', () => {
    const file = { $Name: 'File1', $Type: 'File', $Version: '9', Uuid: '3' };
    const y = screenYail('Screen1', design([label, button, file]), blocks(event(setText(
      '<block type="component_method" id="m"><mutation component_type="File" method_name="MakeDirectory" is_generic="false" instance_name="File1"></mutation><field name="COMPONENT_SELECTOR">File1</field>'
      + '<value name="ARG0"><block type="helpers_dropdown" id="d"><mutation key="FileScope"></mutation><field name="OPTION">App</field></block></value><value name="ARG1"><block type="text" id="t"><field name="TEXT">a</field></block></value></block>',
    ))), new Catalog());
    expect(y.blocks[0]!.code).toContain("(call-component-method-with-blocking-continuation 'File1 'MakeDirectory");
  });

  it('reads old projects whose fields are called title', () => {
    const y = screenYail('Screen1', parseDesign(fixture('factorial', 'Screen1.scm')), parseWorkspace(fixture('factorial', 'Screen1.bky')), new Catalog());
    expect(y.blocks.map((b) => b.code.slice(0, 20))).toEqual(['(define-event Button', '(def (p$factorial $x']);
  });

  it('says what to do with projects from very old versions', () => {
    expect(() => screenYail('Screen1', parseDesign(fixture('moleMash', 'Screen1.scm')), parseWorkspace(fixture('moleMash', 'Screen1.bky')), new Catalog()))
      .toThrow(/opened on the website once/);
  });

  it('uses the Java class of extensions', () => {
    const catalog = new Catalog();
    catalog.addExtension([{ name: 'Adder', type: 'com.example.adder.Adder', version: '1', blockProperties: [], properties: [], events: [], methods: [{ name: 'Add', params: [{ name: 'a', type: 'number' }], returnType: 'number' }] }]);
    const y = screenYail('Screen1', design([{ $Name: 'Adder1', $Type: 'Adder', $Version: '1', Uuid: '4' }]), blocks(''), catalog);
    expect(y.components[2]).toContain('(add-component Screen1 com.example.adder.Adder Adder1');
  });

  it('sends extension properties and dropdowns as the website does', () => {
    const catalog = new Catalog();
    const helper = { type: 'OPTION_LIST', data: { key: 'Duration', tag: 'Duration', className: 'x.toast.Duration', underlyingType: 'java.lang.String', options: [{ name: 'Short', value: 'short' }, { name: 'Long', value: 'long' }] } };
    catalog.addExtension([{
      name: 'Toast', type: 'x.toast.Toast', version: '1', events: [],
      // "false" is true to the website, so it sends the default value.
      properties: [{ name: 'Color', editorType: 'color', defaultValue: '&HFFFFFFFF', alwaysSend: 'false' }, { name: 'Size', editorType: 'integer', defaultValue: '5' }],
      blockProperties: [{ name: 'Color', type: 'number', rw: 'read-write' }, { name: 'Size', type: 'number', rw: 'read-write' }],
      methods: [{ name: 'Show', params: [{ name: 'duration', type: 'text', helper }] }],
    }]);
    const call = '<block type="component_method" id="m"><mutation component_type="Toast" method_name="Show" is_generic="false" instance_name="Toast1"></mutation><field name="COMPONENT_SELECTOR">Toast1</field>'
      + '<value name="ARG0"><block type="helpers_dropdown" id="d"><mutation key="Duration"></mutation><field name="OPTION">Long</field></block></value></block>';
    const y = screenYail('Screen1', design([button, { $Name: 'Toast1', $Type: 'Toast', $Version: '1', Uuid: '5' }]), blocks(event(call)), catalog);
    expect(y.components[2]).toContain("(set-and-coerce-property! 'Toast1 'Color #xFFFFFFFF 'number)");
    expect(y.components[2]).not.toContain("'Size");
    expect(y.blocks[0]!.code).toContain('(static-field x.toast.Duration "Long")');
  });
});

describe('sending', () => {
  it('frames YAIL for the REPL', () => {
    expect(forRepl('(+ 1 2)', '"m1"')).toBe('(begin (require <com.google.youngandroid.runtime>) (process-repl-input "m1" (begin (+ 1 2))))');
  });

  it('escapes texts as App Inventor does', () => {
    expect(yailString('a"b\\c 台')).toBe('"a\\"b\\\\c \\u53f0"');
  });

  it('cuts long forms into pieces that are put together on the phone', () => {
    const code = `(list "${'x'.repeat(40_000)}")`;
    const pieces = chunks(code, 'Q1');
    expect(chunks('(short)', 'Q1')).toEqual(['(short)']);
    expect(pieces[0]).toBe('(define Q1 "")');
    expect(pieces.at(-2)).toBe('(eval (read (open-input-string Q1)))');
    expect(pieces.every((p) => p.length < 16_000)).toBe(true);
    const joined = pieces.slice(1, -2).map((p) => /^\(set! Q1 \(string-append Q1 "(.*)"\)\)$/s.exec(p)![1]!.replace(/\\(.)/g, '$1')).join('');
    expect(joined).toBe(code);
  });
});

it('reads every socket of the old or block', () => {
  const get = (n: string) => `<block type="logic_boolean" id="b${n}"><field name="BOOL">TRUE</field></block>`;
  const or = `<block type="logic_or" id="o"><mutation items="3"></mutation><field name="OP">OR</field><value name="A">${get('1')}</value><value name="B">${get('2')}</value><value name="BOOL2">${get('3')}</value></block>`;
  const y = screenYail('Screen1', design([button]), blocks(event(`<block type="controls_if" id="i"><value name="IF0">${or}</value></block>`)), new Catalog());
  expect(y.blocks[0]!.code).toContain('(or-delayed #t #t #t)');
});
