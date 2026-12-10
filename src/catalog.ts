import blockData from './data/blocks.json' with { type: 'json' };
import componentData from './data/components.json' with { type: 'json' };

/** `options` names the dropdown (a key of OPTIONS) that belongs to a value. */
export interface Param { name: string; type: string; options?: string }
export interface PropertyInfo {
  type: string;
  options?: string;
  /** Readable / writable from blocks. */
  get?: boolean;
  set?: boolean;
  /** Designer editor type; absent when the property cannot be set in the designer. */
  designer?: string;
}
export interface MethodInfo { params: Param[]; returns?: string }
export interface ComponentInfo {
  version: number;
  category: string;
  nonVisible?: boolean;
  properties: Record<string, PropertyInfo>;
  events: Record<string, Param[]>;
  methods: Record<string, MethodInfo>;
}

/** Blockly connection checks; null accepts anything. */
export type Check = string[] | null;
export interface BlockInfo {
  kind: 'value' | 'statement' | 'top';
  output: Check;
  inputs: Record<string, Check | 'statements'>;
  /** Dropdown values, 'variable' for a name the block declares, or free 'text'. */
  fields: Record<string, string[] | 'text' | 'variable'>;
  repeat?: { prefix: string; check: Check };
}

const components = componentData.components as unknown as Record<string, ComponentInfo>;
const blockTypes = blockData.types as unknown as Record<string, { input: Check; output: Check }>;

export const RELEASE = componentData.release;
export const YA_VERSION = componentData.yaVersion;
export const BLOCKS_VERSION = componentData.blocksVersion;
/** Dropdown name -> its choices. */
export const OPTIONS = componentData.options as Record<string, string[]>;
export const BLOCKS = blockData.blocks as unknown as Record<string, BlockInfo>;

/** Blockly checks for a component property/parameter type. Unknown types accept anything. */
export function yailCheck(type: string | undefined, direction: 'input' | 'output'): Check {
  const key = type === 'color' ? 'number' : type;
  return (key && Object.hasOwn(blockTypes, key) && blockTypes[key]![direction]) || null;
}

/** The dropdown of a property or parameter, and whether nothing but its choices fits. */
export function dropdown(item: { type: string; options?: string } | undefined): { name: string; strict: boolean } | undefined {
  if (item?.options) return { name: item.options, strict: false };
  const name = item && /(?:^|\.)(\w+)Enum$/.exec(item.type)?.[1];
  return name && Object.hasOwn(OPTIONS, name) ? { name, strict: true } : undefined;
}

export function suggest(name: string, candidates: Iterable<string>): string {
  const wanted = name.toLowerCase();
  const hits = [...candidates].filter((c) => {
    const l = c.toLowerCase();
    return l === wanted || l.includes(wanted) || wanted.includes(l);
  }).slice(0, 5);
  return hits.length ? ` Did you mean ${hits.join(', ')}?` : '';
}

/** Built-in components plus any extensions bundled in one project. */
export class Catalog {
  private readonly extensions = new Map<string, ComponentInfo>();

  get(type: string): ComponentInfo | undefined {
    return this.extensions.get(type) ?? (Object.hasOwn(components, type) ? components[type] : undefined);
  }

  types(): string[] {
    return [...Object.keys(components), ...this.extensions.keys()];
  }

  /** Registers the descriptors found in an extension's components.json. */
  addExtension(descriptor: unknown): void {
    for (const raw of Array.isArray(descriptor) ? descriptor : [descriptor]) {
      const d = raw as Record<string, any>;
      if (typeof d?.name !== 'string') continue;
      const properties: Record<string, PropertyInfo> = {};
      for (const p of d.blockProperties ?? []) {
        const rw = String(p.rw ?? '');
        properties[p.name] = {
          type: String(p.type),
          ...(rw.startsWith('read') && { get: true }),
          ...((rw === 'read-write' || rw === 'write-only') && { set: true }),
        };
      }
      for (const p of d.properties ?? []) (properties[p.name] ??= { type: 'text' }).designer = String(p.editorType ?? 'string');
      this.extensions.set(d.name, {
        version: Number(d.version) || 1,
        category: 'extension',
        ...(String(d.nonVisible) === 'true' && { nonVisible: true }),
        properties,
        events: Object.fromEntries((d.events ?? []).map((e: any) => [e.name, e.params ?? []])),
        methods: Object.fromEntries((d.methods ?? []).map((m: any) => [m.name, {
          params: m.params ?? [], ...(m.returnType && { returns: String(m.returnType) }),
        }])),
      });
    }
  }
}
