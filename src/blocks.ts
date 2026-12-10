// Converts between Blockly XML (.bky files) and a compact JSON notation.
// The notation is documented for models in guide.ts.
import { randomBytes } from 'node:crypto';
import { BLOCKS, BLOCKS_VERSION, Catalog, OPTIONS, YA_VERSION, dropdown, suggest, yailCheck, type BlockInfo, type Check, type MethodInfo, type PropertyInfo } from './catalog.js';
import { parseXml, serializeXml, walkXml, xml, type Xml } from './xml.js';

export type Json = null | string | number | boolean | Json[] | { [key: string]: Json };
export type Node = { [key: string]: Json };

const BLOCKLY_NS = 'https://developers.google.com/blockly/xml';
const HTML_NS = 'http://www.w3.org/1999/xhtml';
const NUMBER = /^([-+]?[0-9]+)?(\.[0-9]+)?([eE][-+]?[0-9]+)?$|^[-+]?[0-9]+(\.[0-9]*)?([eE][-+]?[0-9]+)?$/;
const CLOCK_ADD = /^Add(Years|Months|Weeks|Days|Hours|Minutes|Seconds|Duration)$/;
// Inputs evaluated outside the scope of the variables their block declares.
const OUTSIDE_SCOPE = new Set(['LIST', 'DICT', 'START', 'END', 'STEP', 'INITANSWER']);
const EVENT_KEYS = ['id', 'x', 'y', 'comment', 'attrs'];

// ---------------------------------------------------------------- workspace

export function parseWorkspace(source: string): Xml {
  if (!source.trim()) return emptyWorkspace();
  const root = parseXml(source);
  if (root.tag !== 'xml') throw new Error('Not a valid .bky file: the root element must be <xml>.');
  return root;
}

export function emptyWorkspace(): Xml {
  return xml('xml', { xmlns: BLOCKLY_NS }, [
    xml('yacodeblocks', { xmlns: HTML_NS, 'ya-version': String(YA_VERSION), 'language-version': String(BLOCKS_VERSION) }),
  ]);
}

export const serializeWorkspace = serializeXml;
export const topBlocks = (ws: Xml): Xml[] => ws.children.filter((c) => c.tag === 'block');

export function languageVersion(ws: Xml): number | undefined {
  const v = ws.children.find((c) => c.tag === 'yacodeblocks')?.attrs['language-version'];
  return v ? Number(v) : undefined;
}

const child = (el: Xml, tag: string) => el.children.find((c) => c.tag === tag);
const fieldsOf = (el: Xml) => el.children.filter((c) => c.tag === 'field' || c.tag === 'title');
const fieldText = (el: Xml, name: string) => fieldsOf(el).find((f) => f.attrs.name === name)?.text;
const mutationArgs = (el: Xml) => (child(el, 'mutation')?.children ?? []).filter((c) => c.tag === 'arg').map((c) => c.attrs.name ?? '');

export interface Procedure { params: string[]; returns: boolean }

export interface Env {
  catalog: Catalog;
  /** Component name -> type for the current screen, including the screen itself. */
  components: Map<string, string>;
  globals: Set<string>;
  procedures: Map<string, Procedure>;
}

/** Collects the globals and procedures declared by a workspace. */
export function environment(ws: Xml, components: Map<string, string>, catalog: Catalog): Env {
  const env: Env = { catalog, components, globals: new Set(), procedures: new Map() };
  for (const b of topBlocks(ws)) {
    if (b.attrs.type === 'global_declaration') env.globals.add(fieldText(b, 'NAME') ?? '');
    const def = /^procedures_def(no)?return$/.exec(b.attrs.type ?? '');
    if (def) env.procedures.set(fieldText(b, 'NAME') ?? '', { params: mutationArgs(b), returns: !def[1] });
  }
  return env;
}

// ------------------------------------------------------------ JSON -> Blockly

type Scope = ReadonlyMap<string, 'event' | 'local'>;
type Want = 'value' | 'statement';
interface Built { el: Xml; kind: Want | 'top' | 'any'; out: Check }

const isNode = (j: Json | undefined): j is Node => typeof j === 'object' && j !== null && !Array.isArray(j);
const newId = () => randomBytes(15).toString('base64url');
const extend = (scope: Scope, names: string[], how: 'event' | 'local'): Scope => new Map([...scope, ...names.map((n) => [n, how] as const)]);

function block(type: string, ...parts: (Xml | undefined)[]): Xml {
  return xml('block', { type, id: newId() }, parts.filter((p) => p !== undefined));
}
const field = (name: string, value: string) => xml('field', { name }, [], value);
const mutation = (attrs: Record<string, string>, children: Xml[] = []) => xml('mutation', { xmlns: HTML_NS, ...attrs }, children);

class Encoder {
  constructor(private readonly env: Env) {}

  top(node: Json, where: string): Xml {
    if (!isNode(node)) throw new Error(`${where}: a top-level block must be an object.`);
    if (node.stack !== undefined) {
      this.only(node, ['stack', 'id', 'x', 'y'], where);
      const first = this.chain(node.stack, new Map(), `${where}.stack`);
      if (!first) throw new Error(`${where}: "stack" must not be empty.`);
      return this.place(first, node);
    }
    return this.place(this.build(node, new Map(), where).el, node);
  }

  private place(el: Xml, node: Node): Xml {
    for (const k of ['id', 'x', 'y']) if (node[k] !== undefined) el.attrs[k] = String(node[k]);
    return el;
  }

  /** A list of statements, linked through <next>. */
  private chain(list: Json | undefined, scope: Scope, where: string): Xml | undefined {
    if (list === undefined || list === null) return undefined;
    if (!Array.isArray(list)) throw new Error(`${where}: expected an array of statements.`);
    let first: Xml | undefined;
    let last: Xml | undefined;
    list.forEach((item, i) => {
      const at = `${where}[${i}]`;
      const b = this.build(item, scope, at, 'statement');
      if (b.kind !== 'statement' && b.kind !== 'any') {
        throw new Error(`${at}: this is a ${b.kind === 'top' ? 'top-level block' : 'value'}, but a statement is needed here.`
          + (b.kind === 'value' ? ' To run it and discard the result use {"block":"controls_eval_but_ignore","inputs":{"VALUE":...}}.' : ''));
      }
      if (last) last.children.push(xml('next', {}, [b.el]));
      else first = b.el;
      last = b.el;
    });
    return first;
  }

  private statements(name: string, list: Json | undefined, scope: Scope, where: string): Xml | undefined {
    const first = this.chain(list, scope, where);
    return first && xml('statement', { name }, [first]);
  }

  /** One value socket. null leaves it empty. */
  private value(name: string, expr: Json | undefined, check: Check, scope: Scope, where: string): Xml | undefined {
    if (expr === undefined || expr === null) return undefined;
    const b = this.build(expr, scope, where, 'value');
    if (b.kind !== 'value' && b.kind !== 'any') throw new Error(`${where}: this is a ${b.kind === 'top' ? 'top-level block' : 'statement'}, but a value is needed here.`);
    if (check && b.out && !check.some((c) => b.out!.includes(c))) {
      throw new Error(`${where}: type mismatch. This socket accepts ${check.join('/')}, but the value is ${b.out.join('/')}.`);
    }
    return xml('value', { name }, [b.el]);
  }

  /** A socket of a component. If it has a dropdown, the name of a choice is enough. */
  private choice(name: string, expr: Json | undefined, item: { type: string; options?: string } | undefined, scope: Scope, where: string): Xml | undefined {
    const list = dropdown(item);
    if (!list) return this.value(name, expr, yailCheck(item?.type, 'input'), scope, where);
    const choices = OPTIONS[list.name]!;
    // A text can also be the real value of a choice, so in a text socket only {"option":...} means the dropdown.
    if (typeof expr === 'string' && (list.strict || (item!.type === 'number' && !NUMBER.test(expr)))) {
      if (!choices.includes(expr)) throw new Error(`${where}: "${expr}" is not one of the choices: ${choices.join(', ')}.`);
      expr = { option: `${list.name}.${expr}` };
    }
    if (list.strict && (typeof expr === 'number' || typeof expr === 'boolean' || Array.isArray(expr))) throw new Error(`${where}: expected one of ${choices.join(', ')}.`);
    const check = list.strict ? [] : yailCheck(item!.type, 'input');
    return this.value(name, expr, check && [...check, `${list.name}Enum`], scope, where);
  }

  private build(j: Json, scope: Scope, where: string, want?: Want): Built {
    if (typeof j === 'string') {
      const multiline = /[\r\n]/.test(j);
      return {
        el: block(multiline ? 'text_multiline_text' : 'text', field('TEXT', j.replaceAll('\r\n', '\n'))),
        kind: 'value', out: NUMBER.test(j) && j !== '' ? ['Number', 'String', 'Key'] : ['String', 'Key'],
      };
    }
    if (typeof j === 'number') {
      if (!Number.isFinite(j)) throw new Error(`${where}: not a finite number.`);
      return { el: block('math_number', field('NUM', String(j))), kind: 'value', out: yailCheck('number', 'output') };
    }
    if (typeof j === 'boolean') return { el: block('logic_boolean', field('BOOL', j ? 'TRUE' : 'FALSE')), kind: 'value', out: yailCheck('boolean', 'output') };
    if (Array.isArray(j)) return this.build({ block: 'lists_create_with', items: j }, scope, where, want);
    if (j === null || typeof j !== 'object') throw new Error(`${where}: expected a block.`);

    const form = FORMS.find((f) => j[f] !== undefined);
    if (!form) throw new Error(`${where}: unrecognized block with keys ${Object.keys(j).join(', ') || '(none)'}. Expected one of ${FORMS.join(', ')}.`);
    const built = this[`$${form}`](j, scope, where, want);
    this.meta(built.el, j, where);
    return built;
  }

  private meta(el: Xml, j: Node, where: string): void {
    if (j.comment !== undefined) {
      const at = el.children.findIndex((c) => ['value', 'statement', 'next'].includes(c.tag));
      el.children.splice(at < 0 ? el.children.length : at, 0, xml('comment', { pinned: 'false', h: '80', w: '160' }, [], String(j.comment)));
    }
    if (j.attrs !== undefined) {
      if (!isNode(j.attrs)) throw new Error(`${where}.attrs: expected an object.`);
      for (const [k, v] of Object.entries(j.attrs)) {
        if (!/^[\w-]+$/.test(k) || ['type', 'id', 'x', 'y'].includes(k)) throw new Error(`${where}.attrs: "${k}" is not allowed.`);
        el.attrs[k] = String(v);
      }
    }
  }

  private only(j: Node, keys: string[], where: string): void {
    const extra = Object.keys(j).filter((k) => !keys.includes(k) && !EVENT_KEYS.includes(k));
    if (extra.length) throw new Error(`${where}: unexpected key "${extra[0]}". Allowed here: ${keys.join(', ')}, comment.`);
  }

  private names(j: Json | undefined, where: string): string[] {
    if (j === undefined) return [];
    if (!Array.isArray(j) || j.some((n) => typeof n !== 'string' || !n)) throw new Error(`${where}: expected an array of names.`);
    if (new Set(j).size !== j.length) throw new Error(`${where}: names must be different.`);
    return j as string[];
  }

  /** Splits "Button1.Text" and resolves the component type. `any` means the left side is a type. */
  private member(ref: Json | undefined, any: boolean, where: string): { target: string; type: string; name: string } {
    const m = typeof ref === 'string' ? /^([^.]+)\.([^.]+)$/.exec(ref) : null;
    if (!m) throw new Error(`${where}: expected "${any ? 'ComponentType' : 'ComponentName'}.Member", not ${JSON.stringify(ref)}.`);
    const target = m[1]!;
    if (any) {
      if (!this.env.catalog.get(target)) throw new Error(`${where}: unknown component type "${target}".${suggest(target, this.env.catalog.types())}`);
      return { target, type: target, name: m[2]! };
    }
    const type = this.env.components.get(target);
    if (!type) throw new Error(`${where}: there is no component named "${target}" on this screen.${suggest(target, this.env.components.keys())}`);
    return { target, type, name: m[2]! };
  }

  private lookup<T>(type: string, kind: 'properties' | 'events' | 'methods', name: string, where: string): T | undefined {
    const info = this.env.catalog.get(type);
    if (!info) return undefined; // Extension without a descriptor: trust the caller.
    const table = info[kind] as Record<string, T>;
    if (!Object.hasOwn(table, name)) {
      const what = { properties: 'property', events: 'event', methods: 'method' }[kind];
      throw new Error(`${where}: ${type} has no ${what} "${name}".${suggest(name, Object.keys(table)) || ` Available: ${Object.keys(table).join(', ') || 'none'}.`}`);
    }
    return table[name];
  }

  // --- events, globals, procedures

  private event(j: Node, any: boolean, scope: Scope, where: string): Built {
    this.only(j, [any ? 'anyEvent' : 'event', 'params', 'do'], where);
    const { target, type, name } = this.member(any ? j.anyEvent : j.event, any, where);
    const defaults = (this.lookup<{ name: string }[]>(type, 'events', name, where) ?? []).map((p) => p.name);
    const renamed = this.names(j.params, `${where}.params`);
    const known = !!this.env.catalog.get(type);
    const generic = any ? ['component', 'notAlreadyHandled'] : [];
    if (known && renamed.length > generic.length + defaults.length) throw new Error(`${where}.params: ${type}.${name} has only ${defaults.length} parameters.`);
    const all = [...generic, ...defaults].map((n, i) => renamed[i] ?? n).concat(known ? [] : renamed);
    // Renamed parameters are ordinary names; only default ones need the eventparam marker.
    let inner = extend(scope, all, 'local');
    inner = extend(inner, [...generic, ...defaults].filter((n, i) => all[i] === n), 'event');
    const attrs: Record<string, string> = { component_type: type, is_generic: String(any) };
    if (!any) attrs.instance_name = target;
    attrs.event_name = name;
    renamed.forEach((n, i) => { attrs[`param_name${i}`] = n; });
    return {
      el: block('component_event', mutation(attrs), any ? undefined : field('COMPONENT_SELECTOR', target), this.statements('DO', j.do, inner, `${where}.do`)),
      kind: 'top', out: null,
    };
  }
  $event(j: Node, scope: Scope, where: string): Built { return this.event(j, false, scope, where); }
  $anyEvent(j: Node, scope: Scope, where: string): Built { return this.event(j, true, scope, where); }

  $global(j: Node, scope: Scope, where: string): Built {
    this.only(j, ['global', 'value'], where);
    return { el: block('global_declaration', field('NAME', String(j.global)), this.value('VALUE', j.value, null, scope, `${where}.value`)), kind: 'top', out: null };
  }

  $procedure(j: Node, scope: Scope, where: string): Built {
    this.only(j, ['procedure', 'params', 'do', 'returns'], where);
    if (j.do !== undefined && j.returns !== undefined) {
      throw new Error(`${where}: use either "do" or "returns". To run statements before returning use "returns":{"do":[...],"return":...}.`);
    }
    const params = this.names(j.params, `${where}.params`);
    const inner = extend(scope, params, 'local');
    const returns = j.returns !== undefined;
    return {
      el: block(returns ? 'procedures_defreturn' : 'procedures_defnoreturn',
        params.length ? mutation({}, params.map((name) => xml('arg', { name }))) : undefined,
        field('NAME', String(j.procedure)), ...params.map((p, i) => field(`VAR${i}`, p)),
        returns ? this.value('RETURN', j.returns, null, inner, `${where}.returns`) : this.statements('STACK', j.do, inner, `${where}.do`)),
      kind: 'top', out: null,
    };
  }

  $callProcedure(j: Node, scope: Scope, where: string): Built {
    this.only(j, ['callProcedure', 'args'], where);
    const name = String(j.callProcedure);
    const proc = this.env.procedures.get(name);
    if (!proc) throw new Error(`${where}: there is no procedure "${name}".${suggest(name, this.env.procedures.keys())}`);
    const args = this.args(j.args, proc.params.length, `procedure ${name}`, where);
    return {
      el: block(proc.returns ? 'procedures_callreturn' : 'procedures_callnoreturn',
        mutation({ name }, proc.params.map((p) => xml('arg', { name: p }))), field('PROCNAME', name),
        ...args.map((a, i) => this.value(`ARG${i}`, a, null, scope, `${where}.args[${i}]`))),
      kind: proc.returns ? 'value' : 'statement', out: null,
    };
  }

  private args(j: Json | undefined, expected: number | undefined, what: string, where: string): Json[] {
    const args = j ?? [];
    if (!Array.isArray(args)) throw new Error(`${where}.args: expected an array.`);
    if (expected !== undefined && args.length !== expected) throw new Error(`${where}: ${what} takes ${expected} argument(s), but ${args.length} were given.`);
    return args;
  }

  // --- component members

  private access(j: Node, any: boolean, set: boolean, ref: string, scope: Scope, where: string): Built {
    this.only(j, [ref, ...(any ? ['of'] : []), ...(set ? ['to'] : [])], where);
    const { target, type, name } = this.member(j[ref], any, where);
    const p = this.lookup<PropertyInfo>(type, 'properties', name, where);
    if (p && !(set ? p.set : p.get)) throw new Error(`${where}: ${type}.${name} cannot be ${set ? 'set' : 'read'} with blocks.`);
    const attrs: Record<string, string> = { component_type: type, set_or_get: set ? 'set' : 'get', property_name: name, is_generic: String(any) };
    if (!any) attrs.instance_name = target;
    return {
      el: block('component_set_get', mutation(attrs), any ? undefined : field('COMPONENT_SELECTOR', target), field('PROP', name),
        any ? this.value('COMPONENT', j.of, [type, 'COMPONENT'], scope, `${where}.of`) : undefined,
        set ? this.choice('VALUE', j.to, p, scope, `${where}.to`) : undefined),
      kind: set ? 'statement' : 'value', out: set ? null : yailCheck(p?.type, 'output'),
    };
  }
  $get(j: Node, scope: Scope, where: string): Built { return this.access(j, false, false, 'get', scope, where); }
  $set(j: Node, scope: Scope, where: string): Built { return this.access(j, false, true, 'set', scope, where); }
  $getAny(j: Node, scope: Scope, where: string): Built { return this.access(j, true, false, 'getAny', scope, where); }
  $setAny(j: Node, scope: Scope, where: string): Built { return this.access(j, true, true, 'setAny', scope, where); }

  private method(j: Node, any: boolean, scope: Scope, where: string, want?: Want): Built {
    this.only(j, any ? ['callAny', 'of', 'args'] : ['call', 'args'], where);
    const { target, type, name } = this.member(any ? j.callAny : j.call, any, where);
    const m = this.lookup<MethodInfo>(type, 'methods', name, where);
    const args = this.args(j.args, m?.params.length, `${type}.${name}`, where);
    const kind: Want = m ? (m.returns ? 'value' : 'statement') : want ?? 'statement';
    const attrs: Record<string, string> = { component_type: type, method_name: name, is_generic: String(any) };
    if (!any) attrs.instance_name = target;
    if (!m) attrs.shape = kind;
    const unit = !any && type === 'Clock' ? CLOCK_ADD.exec(name)?.[1] : undefined;
    if (unit) attrs.timeUnit = unit;
    return {
      el: block('component_method', mutation(attrs), any ? undefined : field('COMPONENT_SELECTOR', target), unit ? field('TIME_UNIT', unit) : undefined,
        any ? this.value('COMPONENT', j.of, [type, 'COMPONENT'], scope, `${where}.of`) : undefined,
        ...args.map((a, i) => this.choice(`ARG${i}`, a, m?.params[i], scope, `${where}.args[${i}]`))),
      kind, out: kind === 'value' ? yailCheck(m?.returns, 'output') : null,
    };
  }
  $call(j: Node, scope: Scope, where: string, want?: Want): Built { return this.method(j, false, scope, where, want); }
  $callAny(j: Node, scope: Scope, where: string, want?: Want): Built { return this.method(j, true, scope, where, want); }

  $component(j: Node, _scope: Scope, where: string): Built {
    this.only(j, ['component'], where);
    const name = String(j.component);
    const type = this.env.components.get(name);
    if (!type) throw new Error(`${where}: there is no component named "${name}" on this screen.${suggest(name, this.env.components.keys())}`);
    return {
      el: block('component_component_block', mutation({ component_type: type, instance_name: name }), field('COMPONENT_SELECTOR', name)),
      kind: 'value', out: [type, 'COMPONENT', 'Key'],
    };
  }

  $option(j: Node, _scope: Scope, where: string): Built {
    this.only(j, ['option'], where);
    const [list = '', name = '', ...rest] = String(j.option).split('.');
    if (!Object.hasOwn(OPTIONS, list)) throw new Error(`${where}: there is no dropdown "${list}".${suggest(list, Object.keys(OPTIONS)) || ` Dropdowns: ${Object.keys(OPTIONS).join(', ')}.`}`);
    if (rest.length || !OPTIONS[list]!.includes(name)) throw new Error(`${where}: "${String(j.option)}" must be ${list}. followed by one of ${OPTIONS[list]!.join(', ')}.`);
    return { el: block('helpers_dropdown', mutation({ key: list }), field('OPTION', name)), kind: 'value', out: ['Key', `${list}Enum`] };
  }

  // --- variables

  private variable(name: Json | undefined, scope: Scope, where: string): (Xml | undefined)[] {
    if (typeof name !== 'string') throw new Error(`${where}: expected a variable name.`);
    const global = name.startsWith('global ');
    const known = global ? this.env.globals.has(name.slice(7)) : scope.has(name);
    if (!known) {
      const available = [...scope.keys(), ...[...this.env.globals].map((g) => `global ${g}`)];
      throw new Error(`${where}: variable "${name}" is not defined here. Available: ${available.join(', ') || 'none'}.`);
    }
    return [scope.get(name) === 'event' ? mutation({}, [xml('eventparam', { name })]) : undefined, field('VAR', name)];
  }
  $var(j: Node, scope: Scope, where: string): Built {
    this.only(j, ['var'], where);
    return { el: block('lexical_variable_get', ...this.variable(j.var, scope, where)), kind: 'value', out: null };
  }
  $setVar(j: Node, scope: Scope, where: string): Built {
    this.only(j, ['setVar', 'to'], where);
    return { el: block('lexical_variable_set', ...this.variable(j.setVar, scope, where), this.value('VALUE', j.to, null, scope, `${where}.to`)), kind: 'statement', out: null };
  }

  $local(j: Node, scope: Scope, where: string): Built {
    this.only(j, ['local', 'do', 'return'], where);
    if (!isNode(j.local) || !Object.keys(j.local).length) throw new Error(`${where}.local: expected an object of names and initial values.`);
    const isValue = j.return !== undefined;
    if (isValue && j.do !== undefined) throw new Error(`${where}: use either "do" or "return" with "local".`);
    const names = Object.keys(j.local);
    const inner = extend(scope, names, 'local');
    return {
      el: block(isValue ? 'local_declaration_expression' : 'local_declaration_statement',
        mutation({}, names.map((name) => xml('localname', { name }))), ...names.map((n, i) => field(`VAR${i}`, n)),
        ...Object.entries(j.local).map(([n, v], i) => this.value(`DECL${i}`, v, null, scope, `${where}.local.${n}`)),
        isValue ? this.value('RETURN', j.return, null, inner, `${where}.return`) : this.statements('STACK', j.do, inner, `${where}.do`)),
      kind: isValue ? 'value' : 'statement', out: null,
    };
  }

  // --- control

  $if(j: Node, scope: Scope, where: string): Built {
    this.only(j, ['if', 'then', 'elseIf', 'else'], where);
    const extra = j.elseIf ?? [];
    if (!Array.isArray(extra)) throw new Error(`${where}.elseIf: expected an array of {"if":..., "then":[...]}.`);
    const branches = [j, ...extra.map((b, i) => {
      if (!isNode(b)) throw new Error(`${where}.elseIf[${i}]: expected {"if":..., "then":[...]}.`);
      this.only(b, ['if', 'then'], `${where}.elseIf[${i}]`);
      return b;
    })];
    const attrs: Record<string, string> = {};
    if (extra.length) attrs.elseif = String(extra.length);
    if (j.else !== undefined) attrs.else = '1';
    return {
      el: block('controls_if', Object.keys(attrs).length ? mutation(attrs) : undefined,
        ...branches.flatMap((b, i) => {
          const at = i ? `${where}.elseIf[${i - 1}]` : where;
          return [this.value(`IF${i}`, b.if, ['Boolean'], scope, `${at}.if`), this.statements(`DO${i}`, b.then, scope, `${at}.then`)];
        }),
        this.statements('ELSE', j.else, scope, `${where}.else`)),
      kind: 'statement', out: null,
    };
  }

  $return(j: Node, scope: Scope, where: string): Built {
    this.only(j, ['do', 'return'], where);
    return {
      el: block('controls_do_then_return', this.statements('STM', j.do, scope, `${where}.do`), this.value('VALUE', j.return, null, scope, `${where}.return`)),
      kind: 'value', out: null,
    };
  }

  // --- everything else

  $block(j: Node, scope: Scope, where: string): Built {
    this.only(j, ['block', 'fields', 'inputs', 'items', 'params', 'mutation'], where);
    const type = String(j.block);
    const info = Object.hasOwn(BLOCKS, type) ? BLOCKS[type]! : undefined;
    if (!info) throw new Error(`${where}: unknown block type "${type}".${suggest(type, Object.keys(BLOCKS))}`);
    if (SPECIAL[type]) throw new Error(`${where}: write ${type} as ${SPECIAL[type]}.`);

    const fields = j.fields ?? {};
    const inputs = j.inputs ?? {};
    if (!isNode(fields) || !isNode(inputs)) throw new Error(`${where}: "fields" and "inputs" must be objects.`);
    for (const [name, v] of Object.entries(fields)) {
      const spec = Object.hasOwn(info.fields, name) ? info.fields[name] : undefined;
      if (!spec) throw new Error(`${where}: ${type} has no field "${name}". Fields: ${Object.keys(info.fields).join(', ') || 'none'}.`);
      if (Array.isArray(spec) && !spec.includes(String(v))) throw new Error(`${where}: ${type}.${name} must be one of ${spec.join(', ')}.`);
    }
    for (const name of Object.keys(inputs)) {
      if (!Object.hasOwn(info.inputs, name)) {
        throw new Error(`${where}: ${type} has no input "${name}". Inputs: ${Object.keys(info.inputs).join(', ') || 'none'}${info.repeat ? ', plus "items"' : ''}.`);
      }
    }
    for (const [name, spec] of Object.entries(info.fields)) {
      if (spec === 'variable' && fields[name] === undefined) throw new Error(`${where}: ${type} needs a variable name in fields.${name}.`);
    }

    const anonymous = type.startsWith('procedures_defanon');
    if (j.params !== undefined && !anonymous) throw new Error(`${where}: ${type} does not take "params".`);
    const params = this.names(j.params, `${where}.params`);
    const declared = [...params, ...Object.entries(info.fields).filter(([, s]) => s === 'variable').map(([n]) => String(fields[n]))];
    const inner = declared.length ? extend(scope, declared, 'local') : scope;

    let mut: Xml | undefined;
    let items: Json[] = [];
    if (info.repeat) {
      if (!Array.isArray(j.items)) throw new Error(`${where}: ${type} needs "items", an array of values.`);
      items = j.items;
      mut = mutation({ items: String(items.length) });
    } else if (j.items !== undefined) throw new Error(`${where}: ${type} does not take "items".`);
    if (params.length) mut = mutation({}, params.map((name) => xml('arg', { name })));
    if (j.mutation !== undefined) {
      if (!isNode(j.mutation) || mut) throw new Error(`${where}.mutation: expected an object, on a block without items or params.`);
      mut = mutation(Object.fromEntries(Object.entries(j.mutation).map(([k, v]) => [k, String(v)])));
    }

    return {
      el: block(type, mut, ...Object.entries(fields).map(([n, v]) => field(n, String(v))), ...params.map((p, i) => field(`VAR${i}`, p)),
        ...Object.entries(info.inputs).map(([name, spec]) => {
          const s = OUTSIDE_SCOPE.has(name) ? scope : inner;
          return spec === 'statements'
            ? this.statements(name, inputs[name], s, `${where}.inputs.${name}`)
            : this.value(name, inputs[name], dynamicCheck(type, name, fields.OP, spec), s, `${where}.inputs.${name}`);
        }),
        ...items.map((v, i) => this.value(repeatName(type, info, i), v, info.repeat!.check, scope, `${where}.items[${i}]`))),
      kind: info.kind, out: info.output,
    };
  }

  $xml(j: Node, _scope: Scope, where: string): Built {
    this.only(j, ['xml'], where);
    const el = parseXml(String(j.xml));
    if (el.tag !== 'block' || !el.attrs.type) throw new Error(`${where}.xml: expected a single <block type="..."> element.`);
    if (child(el, 'next')) throw new Error(`${where}.xml: put following blocks in separate list items instead of <next>.`);
    delete el.attrs.xmlns;
    for (const b of walkXml(el)) if (b.tag === 'block') b.attrs.id ??= newId();
    const info = Object.hasOwn(BLOCKS, el.attrs.type) ? BLOCKS[el.attrs.type] : undefined;
    return { el, kind: info?.kind ?? (el.attrs.type === 'component_event' ? 'top' : 'any'), out: null };
  }
}

// Order matters: "return" also appears inside "local", so it is tried after it.
const FORMS = ['event', 'anyEvent', 'global', 'procedure', 'callProcedure', 'get', 'set', 'getAny', 'setAny', 'call', 'callAny',
  'component', 'option', 'var', 'setVar', 'local', 'if', 'return', 'block', 'xml'] as const;

const SPECIAL: Record<string, string> = {
  global_declaration: '{"global":name,"value":...}',
  lexical_variable_get: '{"var":name}',
  lexical_variable_set: '{"setVar":name,"to":...}',
  local_declaration_statement: '{"local":{...},"do":[...]}',
  local_declaration_expression: '{"local":{...},"return":...}',
  procedures_defnoreturn: '{"procedure":name,"params":[...],"do":[...]}',
  procedures_defreturn: '{"procedure":name,"params":[...],"returns":...}',
  procedures_callnoreturn: '{"callProcedure":name,"args":[...]}',
  procedures_callreturn: '{"callProcedure":name,"args":[...]}',
  controls_if: '{"if":...,"then":[...],"else":[...]}',
  helpers_dropdown: '{"option":"List.Choice"}',
};

const repeatName = (type: string, info: BlockInfo, i: number) => (type.startsWith('logic_') && i < 2 ? 'AB'[i]! : info.repeat!.prefix + i);

/** A few blocks change what a socket accepts depending on their dropdown. */
function dynamicCheck(type: string, input: string, op: Json | undefined, check: Check): Check {
  if (type === 'math_compare' && typeof op === 'string' && !/^(EQ|NEQ)$/.test(op)) return ['Number'];
  if (type === 'text_split' && input === 'AT' && /^SPLITAT(ANY|FIRSTOFANY)$/.test(String(op))) return ['Array'];
  if (type === 'text_contains' && input === 'PIECE' && /^CONTAINS_A/.test(String(op))) return ['Array'];
  return check;
}

/**
 * Encodes top-level blocks. Globals and procedures declared anywhere in the
 * batch are visible to every block in it.
 */
export function encodeBlocks(nodes: Json[], env: Env): Xml[] {
  const merged: Env = { ...env, globals: new Set(env.globals), procedures: new Map(env.procedures) };
  for (const n of nodes) {
    if (!isNode(n)) continue;
    if (typeof n.global === 'string') merged.globals.add(n.global);
    if (typeof n.procedure === 'string') {
      merged.procedures.set(n.procedure, { params: Array.isArray(n.params) ? n.params.map(String) : [], returns: n.returns !== undefined });
    }
  }
  const encoder = new Encoder(merged);
  return nodes.map((n, i) => encoder.top(n, `blocks[${i}]`));
}

// ------------------------------------------------------------ Blockly -> JSON

class Unsupported extends Error {}

class Decoder {
  constructor(private readonly env: Env) {}

  top(el: Xml): Node {
    const place: Node = {};
    if (el.attrs.id) place.id = el.attrs.id;
    for (const k of ['x', 'y']) if (el.attrs[k] !== undefined) place[k] = Number(el.attrs[k]);
    if (child(el, 'next')) return { stack: this.chain(el), ...place };
    return { ...this.node(el, true) as Node, ...place };
  }

  private chain(first: Xml | undefined): Json[] {
    const out: Json[] = [];
    for (let el = first; el; el = child(el, 'next')?.children[0]) out.push(this.node(el));
    return out;
  }

  /** Falls back to raw XML whenever the notation could not reproduce the block. */
  private node(el: Xml, root = false): Json {
    try {
      return this.decode(el, root);
    } catch (e) {
      if (!(e instanceof Unsupported)) throw e;
      const { x, y, ...attrs } = el.attrs;
      return { xml: serializeXml({ ...el, attrs, children: el.children.filter((c) => c.tag !== 'next') }) };
    }
  }

  private decode(el: Xml, root: boolean): Json {
    if (el.tag !== 'block') throw new Unsupported();
    const r = new Reader(el);
    const { type = '', id, x, y, inline, ...attrs } = el.attrs;
    const meta: Node = {};
    if (r.comment !== undefined) meta.comment = r.comment;
    if (Object.keys(attrs).length) meta.attrs = attrs;

    const handler = DECODERS[type];
    const result = handler ? handler.call(this, r) : this.generic(type, r);
    r.finish();
    if (isNode(result)) return { ...result, ...meta };
    // Literals have nowhere to keep an id, position or comment.
    return root || Object.keys(meta).length ? { ...this.generic(type, new Reader(el)), ...meta } : result;
  }

  readonly value = (el: Xml | undefined): Json => (el ? this.node(el) : null);
  readonly list = (el: Xml | undefined): Json[] => this.chain(el);

  args(r: Reader, expected?: number): Json[] {
    const given = r.inputNames().filter((n) => /^ARG\d+$/.test(n)).map((n) => Number(n.slice(3)) + 1);
    const count = expected ?? Math.max(0, ...given);
    if (given.some((n) => n > count)) throw new Unsupported();
    return Array.from({ length: count }, (_, i) => this.value(r.input(`ARG${i}`)));
  }

  /** Reads component_type / instance_name and checks them against the screen. */
  target(r: Reader): { any: boolean; ref: string; type: string } {
    const type = r.attr('component_type') ?? '';
    const any = r.attr('is_generic') === 'true';
    const instance = r.attr('instance_name');
    if (any) {
      if (!this.env.catalog.get(type)) throw new Unsupported();
      return { any, ref: type, type };
    }
    const selected = r.field('COMPONENT_SELECTOR');
    if (!instance || (selected !== undefined && selected !== instance) || this.env.components.get(instance) !== type) throw new Unsupported();
    return { any, ref: instance, type };
  }

  known<T>(type: string, kind: 'properties' | 'events' | 'methods', name: string | undefined): T | undefined {
    const info = this.env.catalog.get(type);
    if (!name) throw new Unsupported();
    if (!info) return undefined;
    const table = info[kind] as Record<string, T>;
    if (!Object.hasOwn(table, name)) throw new Unsupported(); // Removed or deprecated member.
    return table[name];
  }

  procedure(name: string | undefined, returns: boolean, args: string[]): Procedure {
    const p = this.env.procedures.get(name ?? '');
    if (!p || p.returns !== returns || p.params.join('\n') !== args.join('\n')) throw new Unsupported();
    return p;
  }

  private generic(type: string, r: Reader): Node {
    const info = Object.hasOwn(BLOCKS, type) ? BLOCKS[type]! : undefined;
    if (!info || SPECIAL[type]) throw new Unsupported();
    const out: Node = { block: type };
    const params = type.startsWith('procedures_defanon') ? r.mutationChildren('arg') : [];
    params.forEach((p, i) => { if (r.field(`VAR${i}`) !== p) throw new Unsupported(); });
    if (params.length) out.params = params;

    const fields: Node = {};
    for (const [name, spec] of Object.entries(info.fields)) {
      const v = r.field(name);
      if (v === undefined) { if (spec === 'variable') throw new Unsupported(); continue; }
      if (Array.isArray(spec) && !spec.includes(v)) throw new Unsupported();
      fields[name] = v;
    }
    if (Object.keys(fields).length) out.fields = fields;

    const inputs: Node = {};
    for (const [name, spec] of Object.entries(info.inputs)) {
      const v = r.input(name);
      if (v) inputs[name] = spec === 'statements' ? this.list(v) : this.value(v);
    }
    if (Object.keys(inputs).length) out.inputs = inputs;

    if (info.repeat) {
      const count = Number(r.attr('items') ?? NaN);
      if (!Number.isInteger(count)) throw new Unsupported();
      out.items = Array.from({ length: count }, (_, i) => this.value(r.input(repeatName(type, info, i))));
    } else {
      const rest = r.remainingAttrs();
      if (Object.keys(rest).length) out.mutation = rest;
    }
    return out;
  }
}

/** Tracks which parts of a block were understood, so nothing is dropped silently. */
class Reader {
  readonly comment: string | undefined;
  private readonly fields = new Map<string, string>();
  private readonly inputs = new Map<string, Xml>();
  private readonly attrs: Record<string, string> = {};
  private nested: Xml[] = [];

  constructor(el: Xml) {
    for (const c of el.children) {
      const name = c.attrs.name ?? '';
      if (c.tag === 'field' || c.tag === 'title') this.fields.set(name, c.text);
      else if ((c.tag === 'value' || c.tag === 'statement') && c.children.length === 1) this.inputs.set(name, c.children[0]!);
      else if (c.tag === 'mutation') {
        const { xmlns, ...attrs } = c.attrs;
        Object.assign(this.attrs, attrs);
        this.nested = [...c.children];
      } else if (c.tag === 'comment') this.comment = c.text;
      else if (c.tag !== 'next') throw new Unsupported();
    }
  }
  field(name: string): string | undefined { const v = this.fields.get(name); this.fields.delete(name); return v; }
  input(name: string): Xml | undefined { const v = this.inputs.get(name); this.inputs.delete(name); return v; }
  attr(name: string): string | undefined { const v = this.attrs[name]; delete this.attrs[name]; return v; }
  inputNames(): string[] { return [...this.inputs.keys()]; }
  remainingAttrs(): Record<string, string> { const v = { ...this.attrs }; for (const k of Object.keys(v)) delete this.attrs[k]; return v; }
  mutationChildren(tag: string): string[] {
    const hits = this.nested.filter((c) => c.tag === tag);
    this.nested = this.nested.filter((c) => c.tag !== tag);
    return hits.map((c) => c.attrs.name ?? '');
  }
  finish(): void {
    if (this.fields.size || this.inputs.size || Object.keys(this.attrs).length || this.nested.length) throw new Unsupported();
  }
}

function variableName(r: Reader): string {
  const name = r.field('VAR');
  const event = r.mutationChildren('eventparam');
  if (!name || event.some((e) => e !== name)) throw new Unsupported();
  return name;
}

function declaredNames(r: Reader, tag: string): string[] {
  const names = r.mutationChildren(tag);
  names.forEach((n, i) => { if ((r.field(`VAR${i}`) ?? n) !== n) throw new Unsupported(); });
  r.attr('vertical_parameters');
  return names;
}

const DECODERS: Record<string, (this: Decoder, r: Reader) => Json> = {
  text(r) {
    const v = r.field('TEXT');
    if (v === undefined || /[\r\n]/.test(v)) throw new Unsupported();
    return v;
  },
  text_multiline_text(r) {
    const v = (r.field('TEXT') ?? '').replaceAll('&#10;', '\n');
    return v.includes('\n') ? v : { block: 'text_multiline_text', fields: { TEXT: v } };
  },
  math_number(r) {
    const v = r.field('NUM') ?? '';
    return v !== '' && String(Number(v)) === v && Number.isFinite(Number(v)) ? Number(v) : { block: 'math_number', fields: { NUM: v } };
  },
  logic_boolean(r) {
    const v = r.field('BOOL');
    if (v !== 'TRUE' && v !== 'FALSE') throw new Unsupported();
    return v === 'TRUE';
  },
  lists_create_with(r) {
    const count = Number(r.attr('items') ?? NaN);
    if (!Number.isInteger(count)) throw new Unsupported();
    return Array.from({ length: count }, (_, i) => this.value(r.input(`ADD${i}`)));
  },
  component_event(r) {
    const { any, ref, type } = this.target(r);
    const name = r.attr('event_name');
    this.known(type, 'events', name);
    r.attr('vertical_parameters');
    const params: string[] = [];
    for (let p; (p = r.attr(`param_name${params.length}`)) !== undefined;) params.push(p);
    return { [any ? 'anyEvent' : 'event']: `${ref}.${name}`, ...(params.length && { params }), do: this.list(r.input('DO')) };
  },
  component_set_get(r) {
    const { any, ref, type } = this.target(r);
    const set = r.attr('set_or_get') === 'set';
    const name = r.attr('property_name');
    const p = this.known<{ get?: boolean; set?: boolean }>(type, 'properties', name);
    if ((r.field('PROP') ?? name) !== name || (p && !(set ? p.set : p.get))) throw new Unsupported();
    return {
      [(set ? 'set' : 'get') + (any ? 'Any' : '')]: `${ref}.${name}`,
      ...(any && { of: this.value(r.input('COMPONENT')) }),
      ...(set && { to: this.value(r.input('VALUE')) }),
    };
  },
  component_method(r) {
    const { any, ref, type } = this.target(r);
    const name = r.attr('method_name');
    const m = this.known<{ params: unknown[] }>(type, 'methods', name);
    r.attr('shape');
    const unit = r.attr('timeUnit');
    if ((r.field('TIME_UNIT') ?? unit) !== unit || (unit && name !== `Add${unit}`)) throw new Unsupported();
    const of: Node = any ? { of: this.value(r.input('COMPONENT')) } : {};
    const args = this.args(r, m?.params.length);
    return { [any ? 'callAny' : 'call']: `${ref}.${name}`, ...of, ...(args.length && { args }) };
  },
  component_component_block(r) {
    const { any, ref } = this.target(r);
    if (any) throw new Unsupported();
    return { component: ref };
  },
  helpers_dropdown(r) {
    const list = r.attr('key') ?? '';
    const name = r.field('OPTION') ?? r.attr('value') ?? '';
    r.attr('value');
    // Lists of extensions and old choices are not known here.
    if (!Object.hasOwn(OPTIONS, list) || !OPTIONS[list]!.includes(name)) throw new Unsupported();
    return { option: `${list}.${name}` };
  },
  global_declaration(r) {
    return { global: r.field('NAME') ?? '', value: this.value(r.input('VALUE')) };
  },
  lexical_variable_get: (r) => ({ var: variableName(r) }),
  lexical_variable_set(r) {
    return { setVar: variableName(r), to: this.value(r.input('VALUE')) };
  },
  local_declaration_statement(r) {
    const local = Object.fromEntries(declaredNames(r, 'localname').map((n, i) => [n, this.value(r.input(`DECL${i}`))]));
    return { local, do: this.list(r.input('STACK')) };
  },
  local_declaration_expression(r) {
    const local = Object.fromEntries(declaredNames(r, 'localname').map((n, i) => [n, this.value(r.input(`DECL${i}`))]));
    return { local, return: this.value(r.input('RETURN')) };
  },
  procedures_defnoreturn(r) {
    const params = declaredNames(r, 'arg');
    return { procedure: r.field('NAME') ?? '', ...(params.length && { params }), do: this.list(r.input('STACK')) };
  },
  procedures_defreturn(r) {
    const params = declaredNames(r, 'arg');
    return { procedure: r.field('NAME') ?? '', ...(params.length && { params }), returns: this.value(r.input('RETURN')) };
  },
  procedures_callnoreturn(r) { return callProcedure(this, r, false); },
  procedures_callreturn(r) { return callProcedure(this, r, true); },
  controls_if(r) {
    const extra = Number(r.attr('elseif') ?? 0);
    const hasElse = Number(r.attr('else') ?? 0) > 0;
    const branch = (i: number): Node => ({ if: this.value(r.input(`IF${i}`)), then: this.list(r.input(`DO${i}`)) });
    return {
      ...branch(0),
      ...(extra && { elseIf: Array.from({ length: extra }, (_, i) => branch(i + 1)) }),
      ...(hasElse && { else: this.list(r.input('ELSE')) }),
    };
  },
  controls_do_then_return(r) {
    return { do: this.list(r.input('STM')), return: this.value(r.input('VALUE')) };
  },
};

function callProcedure(d: Decoder, r: Reader, returns: boolean): Node {
  const name = r.attr('name');
  const p = d.procedure(name, returns, r.mutationChildren('arg'));
  if ((r.field('PROCNAME') ?? name) !== name) throw new Unsupported();
  const args = d.args(r, p.params.length);
  return { callProcedure: name!, ...(args.length && { args }) };
}

export function decodeBlocks(blocks: Xml[], env: Env): Node[] {
  const decoder = new Decoder(env);
  return blocks.map((b) => decoder.top(b));
}

// -------------------------------------------------------------------- editing

/** Places blocks that have no position below everything already on the workspace. */
export function layOut(ws: Xml, added: Xml[]): void {
  const height = (b: Xml) => 60 + 34 * [...walkXml(b)].filter((e) => e.tag === 'block').length;
  const placed = topBlocks(ws).filter((b) => b.attrs.y !== undefined && !added.includes(b));
  let y = placed.length ? Math.max(...placed.map((b) => Number(b.attrs.y) + height(b))) : 20;
  for (const b of added) {
    if (b.attrs.x !== undefined && b.attrs.y !== undefined) continue;
    b.attrs.x = '20';
    b.attrs.y = String(Math.round(y));
    y += height(b);
  }
}

/** Gives every block a unique id. Earlier blocks keep theirs. */
export function uniqueIds(ws: Xml): void {
  const seen = new Set<string>();
  for (const el of walkXml(ws)) {
    if (el.tag !== 'block') continue;
    if (!el.attrs.id || seen.has(el.attrs.id)) el.attrs.id = newId();
    seen.add(el.attrs.id);
  }
}

export function insertBlocks(ws: Xml, added: Xml[]): void {
  const last = ws.children.findIndex((c) => c.tag === 'yacodeblocks');
  ws.children.splice(last < 0 ? ws.children.length : last, 0, ...added);
  layOut(ws, added);
}

/** Updates every reference to a component after it was renamed. */
export function renameInBlocks(ws: Xml, from: string, to: string): number {
  let count = 0;
  for (const b of walkXml(ws)) {
    const m = b.tag === 'block' ? child(b, 'mutation') : undefined;
    if (!m || m.attrs.instance_name !== from) continue;
    m.attrs.instance_name = to;
    for (const f of fieldsOf(b)) if (f.attrs.name === 'COMPONENT_SELECTOR') f.text = to;
    count++;
  }
  return count;
}

/** Top-level blocks that mention any of the given components. */
export function blocksUsing(ws: Xml, names: Set<string>): Xml[] {
  return topBlocks(ws).filter((top) => [...walkXml(top)].some((e) => e.tag === 'mutation' && names.has(e.attrs.instance_name ?? '')));
}
