// A minimal element tree for Blockly XML. Blockly never mixes text and child
// elements, so an element has either text or children. Namespaces are kept as
// plain xmlns attributes, which lets untouched blocks round-trip unchanged.
import { DOMParser } from '@xmldom/xmldom';

export interface Xml {
  tag: string;
  attrs: Record<string, string>;
  children: Xml[];
  text: string;
}

export const xml = (tag: string, attrs: Record<string, string> = {}, children: Xml[] = [], text = ''): Xml => ({ tag, attrs, children, text });

export function parseXml(source: string): Xml {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error('DOCTYPE and ENTITY are not allowed in block XML.');
  let problem: string | undefined;
  let root;
  try {
    root = new DOMParser({ onError: (level, message) => { if (level !== 'warning') problem ??= message; } })
      .parseFromString(source, 'text/xml').documentElement;
  } catch (e) {
    problem ??= (e as Error).message;
  }
  if (problem || !root) throw new Error(`Invalid XML: ${problem ?? 'no root element'}`);
  return convert(root as unknown as DomElement);
}

interface DomElement {
  nodeType: number;
  tagName: string;
  textContent: string | null;
  attributes: { length: number; item(i: number): { name: string; value: string } | null };
  childNodes: { length: number; item(i: number): DomElement | null };
}

function convert(el: DomElement): Xml {
  const out = xml(el.tagName);
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes.item(i)!;
    out.attrs[a.name] = a.value;
  }
  for (let i = 0; i < el.childNodes.length; i++) {
    const n = el.childNodes.item(i)!;
    if (n.nodeType === 1) out.children.push(convert(n));
  }
  if (!out.children.length) out.text = el.textContent ?? '';
  return out;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\n': '&#10;', '\r': '&#13;', '\t': '&#9;' };

function clean(s: string): string {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/.test(s)) throw new Error('Text contains control characters that cannot be stored in a block.');
  return s;
}

export function serializeXml(el: Xml): string {
  const attrs = Object.entries(el.attrs).map(([k, v]) => ` ${k}="${clean(v).replace(/[&<>"\n\r\t]/g, (c) => ESCAPES[c]!)}"`).join('');
  const body = el.children.length ? el.children.map(serializeXml).join('') : clean(el.text).replace(/[&<>\r]/g, (c) => ESCAPES[c]!);
  return `<${el.tag}${attrs}>${body}</${el.tag}>`;
}

export function* walkXml(el: Xml): Generator<Xml> {
  yield el;
  for (const c of el.children) yield* walkXml(c);
}
