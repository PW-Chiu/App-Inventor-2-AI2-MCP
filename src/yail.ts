// Turns a screen of a project into YAIL, the language the AI Companion runs, the way the
// App Inventor website does when it is connected to the Companion. The code generators are
// App Inventor's own (src/data/yail.json, Apache License 2.0); they run here unchanged,
// against a small stand-in for the parts of Blockly that they use.
import vm from 'node:vm';
import yailData from './data/yail.json' with { type: 'json' };
import { BLOCKS, type Catalog, type ComponentInfo } from './catalog.js';
import type { Component, ScreenDesign } from './design.js';
import type { Xml } from './xml.js';

interface OptionList { className: string; underlyingType: string; options: { name: string; value: string }[] }
const OPTION_LISTS = yailData.optionLists as Record<string, OptionList>;
const CONTINUATIONS = yailData.continuations as Record<string, string[]>;
const ALWAYS_SEND = yailData.alwaysSend as Record<string, Record<string, string>>;
const SOURCES = yailData.sources as Record<string, string>;
const DESIGNER_TYPES = yailData.designerTypes as Record<string, Record<string, string>>;
/** Events and methods whose blocks are hidden; the catalog leaves them out. */
const HIDDEN = yailData.members as Record<string, { events: Record<string, { name: string; type: string }[]>; methods: Record<string, { params: { name: string; type: string }[]; returns?: string }> }>;
const FIELD_DEFAULTS = yailData.fieldDefaults as Record<string, Record<string, string>>;
const ORDER = ['yail', 'colors', 'componentblock', 'control', 'dictionaries', 'helpers', 'lists', 'logic', 'math', 'matrices', 'procedures', 'text', 'variables'];
const RUNTIME = 'com.google.appinventor.components.runtime.';
const COMMON = 'com.google.appinventor.components.common.';
const OLD = 'Projects saved by an old version of App Inventor must first be opened on the website once, which updates them.';
const CLOCK_METHODS = ['AddYears', 'AddMonths', 'AddWeeks', 'AddDays', 'AddHours', 'AddMinutes', 'AddSeconds', 'AddDuration'];

/** What the editor sends for one screen, in this order. */
export interface ScreenYail {
  /** Clears the Companion's screen and sets it up with the components. */
  components: string[];
  /** One form per event handler, procedure and global variable, keyed by block id. */
  blocks: { id: string; code: string }[];
  /** Runs the Initialize events, once the blocks are defined. */
  initialize: string;
}

/** The YAIL type of a value as the Companion checks it. */
function yailType(type: string | undefined): string {
  if (!type) return 'any';
  if (type === 'color') return 'number';
  if (/^\w+Enum$/.test(type)) return COMMON + type;
  return type;
}

/** App Inventor's ComponentDatabase, as far as the generators use it. */
class ComponentDatabase {
  constructor(private readonly catalog: Catalog) {}

  private info(type: string): ComponentInfo {
    const info = this.catalog.get(type);
    if (!info) throw new Error(`Unknown component type ${type}. ${OLD}`);
    return info;
  }

  className(type: string): string {
    return this.info(type).className ?? RUNTIME + type;
  }

  getType(type: string) {
    const className = this.className(type);
    const always = ALWAYS_SEND[type] ?? {};
    const properties: Record<string, { name: string; alwaysSend?: boolean; defaultValue?: string }> = {};
    for (const [name, p] of Object.entries(this.info(type).properties)) properties[name] = p.sent === undefined ? { name } : { name, alwaysSend: true, defaultValue: p.sent };
    for (const [name, value] of Object.entries(always)) properties[name] = { name, alwaysSend: true, defaultValue: value };
    return { type: className, componentInfo: { type: className }, properties };
  }

  getPropertyForType(type: string, name: string): { type: string } | undefined {
    const p = this.catalog.get(type)?.properties[name];
    if (p && (p.get || p.set)) return { type: yailType(p.type) };
    // Hidden blocks still have a type, which the catalog leaves out. Properties without any block go as "any".
    const hidden = DESIGNER_TYPES[type]?.[name];
    return hidden ? { type: hidden } : undefined;
  }

  getOptionList(key: string): OptionList {
    const list = OPTION_LISTS[key] ?? this.catalog.optionLists.get(key);
    if (!list) throw new Error(`Unknown dropdown ${key}.`);
    return list;
  }

  event(type: string, name: string): { name: string; type: string }[] {
    const params = this.info(type).events[name] ?? HIDDEN[type]?.events[name];
    if (!params) throw new Error(`${type} has no event ${name}.`);
    return params.map((p) => ({ name: p.name, type: yailType(p.type) }));
  }

  method(type: string, name: string) {
    const m = this.info(type).methods[name] ?? HIDDEN[type]?.methods[name];
    if (!m) throw new Error(`${type} has no method ${name}.`);
    return {
      parameters: m.params.map((p) => ({ name: p.name, type: yailType(p.type) })),
      ...(m.returns && { returnType: yailType(m.returns) }),
      continuation: !!(m as { waits?: boolean }).waits || !!CONTINUATIONS[type]?.includes(name),
    };
  }

  property(type: string, name: string): { type: string } {
    const p = this.info(type).properties[name];
    if (!p) throw new Error(`${type} has no property ${name}.`);
    return { type: yailType(p.type) };
  }
}

const child = (el: Xml, tag: string, name?: string) => el.children.find((c) => c.tag === tag && (name === undefined || c.attrs.name === name));
const blockIn = (el: Xml | undefined) => el?.children.find((c) => c.tag === 'block' || c.tag === 'shadow');

/** A block of the saved XML, with the members of a Blockly block that the generators read. */
class Block {
  readonly type: string;
  readonly id: string;
  readonly disabled: boolean;
  readonly workspace: { getComponentDatabase: () => ComponentDatabase };
  private readonly mutation: Xml | undefined;
  private readonly m: Record<string, string>;
  [key: string]: unknown;

  constructor(private readonly el: Xml, private readonly db: ComponentDatabase) {
    this.type = el.attrs.type ?? '';
    this.id = el.attrs.id ?? '';
    // Newer versions of Blockly save why a block is disabled, older ones only that it is.
    this.disabled = el.attrs.disabled === 'true' || el.attrs.enabled === 'false' || !!el.attrs['disabled-reasons'];
    this.workspace = { getComponentDatabase: () => db };
    this.mutation = child(el, 'mutation');
    this.m = this.mutation?.attrs ?? {};
    const m = this.m;
    const number = (key: string, fallback = 0) => (m[key] === undefined ? fallback : Number(m[key]));
    // What each block keeps from its mutation, under the names App Inventor's blocks use.
    this.itemCount_ = number('items', 2);
    this.elseifCount_ = number('elseif');
    this.elseCount_ = number('else');
    this.typeName = m.component_type;
    this.instanceName = m.instance_name;
    this.eventName = m.event_name;
    this.methodName = m.method_name;
    this.propertyName = m.property_name;
    this.isGeneric = m.is_generic === 'true';
    this.setOrGet = m.set_or_get;
    this.key_ = m.key;
    this.confounder = m.confounder;
    this.arguments_ = this.mutation?.children.filter((c) => c.tag === 'arg').map((c) => c.attrs.name ?? '') ?? [];
    const param = this.mutation && child(this.mutation, 'eventparam');
    if (param) this.eventparam = param.attrs.name;
    this.repeatingInputName = REPEATING[this.type];
    this.opField = { getValue: () => this.getFieldValue('OP') };
    this.category = this.type.startsWith('component_') ? 'Component' : 'Other';
    this.nextConnection = { targetBlock: () => this.getNextBlock() };
  }

  getFieldValue(name: string): string | null {
    // Old projects call fields "title".
    const f = child(this.el, 'field', name) ?? child(this.el, 'title', name);
    if (f) return f.text;
    // A field missing from the XML keeps the value the block starts with.
    const choices = BLOCKS[this.type]?.fields[name];
    return FIELD_DEFAULTS[this.type]?.[name] ?? (Array.isArray(choices) ? choices[0]! : null);
  }

  getField(name: string) {
    const value = this.getFieldValue(name);
    return value === null ? null : { getValue: () => value };
  }

  getInput(name: string): object | null {
    if (child(this.el, 'value', name) || child(this.el, 'statement', name)) return {};
    // The arguments of a procedure call exist even when nothing is plugged in.
    const arg = /^ARG(\d+)$/.exec(name);
    return arg && Number(arg[1]) < (this.arguments_ as string[]).length ? {} : null;
  }

  getInputTargetBlock(name: string): Block | null {
    const target = blockIn(child(this.el, 'value', name) ?? child(this.el, 'statement', name));
    return target ? new Block(target, this.db) : null;
  }

  getNextBlock(): Block | null {
    const next = blockIn(child(this.el, 'next'));
    return next ? new Block(next, this.db) : null;
  }

  getVars(): string[] {
    return this.arguments_ as string[];
  }

  getParameters(): { name: string; type: string }[] {
    const params = this.db.event(this.typeName as string, this.eventName as string);
    return this.isGeneric ? [{ name: 'component', type: 'component' }, { name: 'notAlreadyHandled', type: 'boolean' }, ...params] : params;
  }

  getMethodTypeObject() {
    return this.db.method(this.typeName as string, this.methodName as string);
  }

  getPropertyObject(name: string) {
    return this.db.property(this.typeName as string, name);
  }

  isBadBlock(): boolean {
    return false;
  }

  /** text_contains: which of contains, contains any and contains all. */
  getMode(): string | null {
    return this.getFieldValue('OP');
  }

  getCommentText(): string {
    return '';
  }
}

const REPEATING: Record<string, string> = {
  logic_operation: 'BOOL', logic_or: 'BOOL', lists_create_with: 'ADD', lists_add_items: 'ITEM', dictionaries_create_with: 'ADD',
  math_add: 'NUM', math_multiply: 'NUM', math_bitwise: 'NUM', math_on_list: 'NUM', matrices_create: 'DIM',
};

/** Blockly's code generator, as far as App Inventor's generators build on it. */
class Generator {
  forBlock: Record<string, (block: Block, generator: Generator) => unknown> = Object.create(null);
  INDENT = '  ';
  constructor(readonly name: string) {}

  blockToCode(block: Block | null, thisOnly?: boolean): string | [string, number] {
    if (!block) return '';
    if (block.disabled) return thisOnly ? '' : this.blockToCode(block.getNextBlock());
    const generate = this.forBlock[block.type];
    if (typeof generate !== 'function') throw new Error(`There is no YAIL for blocks of type ${block.type}. ${OLD}`);
    const code = generate.call(block, block, this);
    const scrub = (this as unknown as { scrub_: (b: Block, c: string, t?: boolean) => string }).scrub_.bind(this);
    if (Array.isArray(code)) return [scrub(block, code[0] as string, true), code[1] as number];
    if (typeof code === 'string') return scrub(block, code, thisOnly);
    if (code === null) return '';
    throw new Error(`The YAIL for ${block.type} is not text.`);
  }

  valueToCode(block: Block, name: string, outerOrder: number): string {
    const target = block.getInputTargetBlock(name);
    if (!target) return '';
    const tuple = this.blockToCode(target);
    if (tuple === '') return '';
    if (!Array.isArray(tuple)) throw new Error(`${target.type} has no value, but is plugged into ${name} of ${block.type}.`);
    const [code, innerOrder] = tuple;
    if (!code) return '';
    // Blockly's rule for brackets; YAIL's orders hardly ever call for them.
    let parens = false;
    if (outerOrder <= innerOrder && !(outerOrder === innerOrder && (outerOrder === 0 || outerOrder === 99))) parens = true;
    return parens ? `(${code})` : code;
  }

  statementToCode(block: Block, name: string): string {
    const code = this.blockToCode(block.getInputTargetBlock(name));
    if (typeof code !== 'string') throw new Error(`A value is plugged into the statements ${name} of ${block.type}.`);
    return code ? this.prefixLines(code, this.INDENT) : code;
  }

  prefixLines(text: string, prefix: string): string {
    return prefix + text.replace(/(?!\n$)\n/g, '\n' + prefix);
  }
}

type Yail = Generator & Record<string, any>;
let yail: Yail | undefined;

/** Loads App Inventor's generators once. */
function generators(): Yail {
  if (yail) return yail;
  const AI: Record<string, any> = {};
  const Blockly: Record<string, any> = {
    Generator,
    Msg: { LANG_VARIABLES_GLOBAL_PREFIX: 'global' },
    GLOBAL_KEYWORD: 'global',
    usePrefixInYail: false,
    unprefixName: (name: string) => (name.startsWith('global ') ? ['global', name.slice(7)] : ['', name]),
    possiblyPrefixYailNameWith: () => (name: string) => name,
    LexicalVariable: { getEventParam: () => undefined, checkIdentifier: (name: string) => ({ isLegal: true, transformed: name }) },
    ComponentBlock: { isClockMethodName: (name: string) => CLOCK_METHODS.includes(name) },
    Blocks: { math_number_radix: { PREFIX: { DEC: '', BIN: '0b', OCT: '0o', HEX: '0x' } }, component_method: {} },
  };
  // `c` is assigned without a declaration in yail.js, which strict mode allows only for an existing global.
  const context = vm.createContext({ AI, Blockly, goog: { provide: () => undefined, require: () => undefined }, top: { chatproxyinfo: { model: {} } }, c: undefined, console });
  // Some generators reach built-ins such as Math through the browser's window.
  context.window = vm.runInContext('this', context);
  for (const name of ORDER) vm.runInContext(SOURCES[name]!, context, { filename: `appinventor/${name}.js` });
  yail = AI.Yail as Yail;
  return yail;
}

function componentNames(c: Component, names: string[] = []): string[] {
  names.push(c.$Name);
  for (const k of c.$Components ?? []) componentNames(k, names);
  return names;
}

/** The YAIL that the website sends to the Companion for one screen. */
export function screenYail(screen: string, design: ScreenDesign, workspace: Xml, catalog: Catalog): ScreenYail {
  const gen = generators();
  const db = new ComponentDatabase(catalog);
  gen.forRepl = true;
  try {
    const form = design.Properties;
    const lines: string[] = [];
    if (screen !== 'Screen1') lines.push(gen.getComponentRenameString('Screen1', screen));
    lines.push(...gen.getComponentLines(screen, form, null, {}, true, (n: string) => n, db));
    const components = [
      gen.YAIL_CLEAR_FORM,
      gen.YAIL_SET_FORM_NAME_BEGIN + screen + gen.YAIL_SET_FORM_NAME_END,
      lines.join('\n'),
      gen.YAIL_INIT_RUNTIME,
    ];
    const blocks: ScreenYail['blocks'] = [];
    const emitted = new Set<string>();
    for (const el of workspace.children.filter((c) => c.tag === 'block')) {
      const block = new Block(el, db);
      const event = block.type === 'component_event' && `${block.isGeneric ? block.typeName : block.instanceName}.${block.eventName}`;
      if (block.disabled) {
        // A disabled event handler must replace one the Companion may still have.
        if (event && !emitted.has(event)) blocks.push({ id: block.id, code: gen.disabledEventBlockToCode(block) });
        continue;
      }
      if (!event && !['global_declaration', 'procedures_defnoreturn', 'procedures_defreturn'].includes(block.type)) continue;
      if (event) emitted.add(event);
      blocks.push({ id: block.id, code: gen.blockToCode(block) as string });
    }
    const names = [...new Set(componentNames(form))];
    return { components, blocks, initialize: gen.getComponentInitializationString(screen, names) };
  } finally {
    gen.forRepl = false;
  }
}

/** A text as a YAIL string, escaped as App Inventor does it. */
export function yailString(text: string): string {
  return generators().quote_(text) as string;
}

/** Puts YAIL in the frame the Companion expects; `id` comes back with the result. */
export function forRepl(code: string, id = '-1'): string {
  return `(begin (require <com.google.youngandroid.runtime>) (process-repl-input ${id} (begin ${code})))`;
}

/** Defines protect-enum, which dropdown blocks use. The website sends it before the first block. */
export const PROTECT_ENUM = "(define-syntax protect-enum (lambda (x) (syntax-case x () ((_ enum-value number-value) "
  + "(if (< com.google.appinventor.components.common.YaVersion:BLOCKS_LANGUAGE_VERSION 34) #'number-value #'enum-value)))))";

/** Long forms are cut into pieces that each fit into one WebRTC message, as the website does. */
export function chunks(code: string, symbol: string): string[] {
  const size = 15000;
  if (code.length <= size) return [code];
  const out = [`(define ${symbol} "")`];
  for (let i = 0; i < code.length; i += size) {
    const piece = code.slice(i, i + size).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    out.push(`(set! ${symbol} (string-append ${symbol} "${piece}"))`);
  }
  out.push(`(eval (read (open-input-string ${symbol})))`, `(set! ${symbol} #!null)`);
  return out;
}
