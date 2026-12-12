// Reading and writing .scm files: the component tree of one screen.
import { randomInt } from 'node:crypto';
import { Catalog, YA_VERSION, suggest } from './catalog.js';

const PREFIX = '#|\n$JSON\n';
const SUFFIX = '\n|#';

export interface Component {
  $Name: string;
  $Type: string;
  $Version: string;
  $Components?: Component[];
  [property: string]: unknown;
}
export interface ScreenDesign {
  YaVersion: string;
  Source: string;
  Properties: Component;
  [key: string]: unknown;
}
export type PropertyValue = string | number | boolean;

export function parseDesign(source: string): ScreenDesign {
  const text = source.replaceAll('\r\n', '\n');
  const start = text.lastIndexOf(PREFIX);
  const end = text.lastIndexOf(SUFFIX);
  if (start < 0 || end < start) throw new Error('Not a valid .scm file: the $JSON section is missing.');
  const design = JSON.parse(text.slice(start + PREFIX.length, end)) as ScreenDesign;
  if (!design.Properties?.$Name) throw new Error('Not a valid .scm file: the screen has no properties.');
  return design;
}

/** Same escaping as AI2's own StringUtils.toJson, so untouched files stay byte-identical. */
export function serializeDesign(design: ScreenDesign): string {
  const json = JSON.stringify(design)
    .replaceAll('/', '\\/')
    .replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  return PREFIX + json + SUFFIX;
}

export function newDesign(screen: string, formVersion: number, properties: Record<string, string>): ScreenDesign {
  return {
    authURL: [],
    YaVersion: String(YA_VERSION),
    Source: 'Form',
    Properties: { $Name: screen, $Type: 'Form', $Version: String(formVersion), Uuid: '0', ...properties },
  };
}

export function* walkComponents(root: Component, parent?: Component): Generator<{ component: Component; parent?: Component }> {
  yield { component: root, ...(parent && { parent }) };
  for (const child of root.$Components ?? []) yield* walkComponents(child, root);
}

export function findComponent(design: ScreenDesign, name: string): { component: Component; parent?: Component } {
  const names: string[] = [];
  for (const hit of walkComponents(design.Properties)) {
    if (hit.component.$Name === name) return hit;
    names.push(hit.component.$Name);
  }
  throw new Error(`There is no component named "${name}" on ${design.Properties.$Name}.${suggest(name, names)}`);
}

const WORDS: Record<string, Record<string, string>> = {
  horizontal_alignment: { left: '1', right: '2', center: '3' },
  vertical_alignment: { top: '1', center: '2', bottom: '3' },
  textalignment: { left: '0', center: '1', right: '2' },
  button_shape: { default: '0', rounded: '1', rectangular: '2', oval: '3' },
  length: { automatic: '-1', fill: '-2' },
};

const TYPEFACES: Record<string, string> = { default: '0', sans: '1', sansserif: '1', serif: '2', mono: '3', monospace: '3' };

/** Converts a friendly value (true, "#FF0000", "fill", "50%") to what .scm files store. */
export function encodeProperty(editor: string, value: PropertyValue, label: string): string {
  const bad = (expected: string) => new Error(`${label} must be ${expected}, not ${JSON.stringify(value)}.`);
  if (editor === 'boolean' || editor === 'visibility') {
    const t = String(value).toLowerCase();
    if (t !== 'true' && t !== 'false') throw bad('true or false');
    return t === 'true' ? 'True' : 'False';
  }
  const text = String(value);
  if (editor === 'color') {
    const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(text);
    if (hex) return `&H${(hex[2] ?? 'FF').toUpperCase()}${hex[1]!.toUpperCase()}`;
    if (!/^&H[0-9a-f]{8}$/i.test(text)) throw bad('a color such as "#RRGGBB", "#RRGGBBAA" or "&HAARRGGBB"');
    return text;
  }
  if (editor === 'typeface') {
    // 0-3 are the built-in fonts; anything else is read as the name of a font file in the assets.
    const word = TYPEFACES[text.toLowerCase().replace(/[\s_-]/g, '')];
    if (word) return word;
    if (/^[0-3]$/.test(text) || /\.(ttf|otf)$/i.test(text)) return text;
    throw bad('0 (default), 1 (sans serif), 2 (serif), 3 (monospace) or the name of a .ttf or .otf file among the assets');
  }
  const words = WORDS[editor];
  if (words) {
    const word = words[text.toLowerCase()];
    if (word) return word;
    if (editor === 'length') {
      const percent = /^(\d{1,3})%$/.exec(text);
      if (percent && Number(percent[1]) <= 100) return String(-1000 - Number(percent[1]));
    }
    if (!/^-?\d+$/.test(text)) {
      throw bad(`a number or one of ${Object.keys(words).join(', ')}${editor === 'length' ? ', or a percentage such as "50%"' : ''}`);
    }
  }
  if (/integer|float/.test(editor) && (text.trim() === '' || !Number.isFinite(Number(text)))) throw bad('a number');
  return text;
}

export function setProperties(component: Component, values: Record<string, PropertyValue>, catalog: Catalog, parentType?: string): void {
  const info = catalog.get(component.$Type);
  for (const [name, value] of Object.entries(values)) {
    if (name.startsWith('$') || name === 'Uuid') throw new Error(`"${name}" cannot be set as a property.`);
    const cell = (name === 'Row' || name === 'Column') && parentType === 'TableArrangement';
    const editor = cell ? 'integer' : info?.properties[name]?.designer;
    if (info && !editor) {
      const known = Object.entries(info.properties).filter(([, p]) => p.designer).map(([n]) => n);
      const blocksOnly = info.properties[name]?.set ? ' It can only be set with blocks.' : '';
      throw new Error(`${component.$Type} has no designer property "${name}".${blocksOnly || suggest(name, known)}`);
    }
    component[name] = encodeProperty(editor ?? 'string', value, `${component.$Name}.${name}`);
  }
}

// Same rules as AI2's TextValidators.
const DISALLOWED = '\\-!&%^/>=<`\'"#:;,\\\\*+.()|{}\\[\\] \\u0000-\\u001F\\u007F-\\u00A0\\u00AD\\u1680\\u2000-\\u200F\\u2028-\\u202F\\u205F-\\u2064\\u2066-\\u206F\\u3000\\uFEFF';
const COMPONENT_NAME = new RegExp(`^[^${DISALLOWED}0-9][^${DISALLOWED}]*$`);
const RESERVED = new Set(('CsvUtil Double Float Integer JavaCollection JavaIterator KawaEnvironment Long Short SimpleForm String Pattern '
  + 'YailDictionary YailList YailNumberToString YailRuntimeError abstract continue for new switch assert default goto package '
  + 'synchronized boolean do if private this break double implements protected throw byte else import public throws case enum '
  + 'instanceof return transient catch extends int short try char final interface static void class finally long strictfp '
  + 'volatile const float native super while begin def foreach forrange JavaStringUtils quote').split(' '));

export function checkComponentName(name: string): void {
  if (!COMPONENT_NAME.test(name)) throw new Error(`"${name}" is not a valid name: no spaces or punctuation, and it cannot start with a digit.`);
  if (RESERVED.has(name)) throw new Error(`"${name}" is a reserved word in App Inventor.`);
}

/** Projects and screens become Java packages and classes, so only ASCII is allowed. */
export function checkIdentifier(name: string, what: string): void {
  if (!/^[a-zA-Z]\w*$/.test(name)) throw new Error(`"${name}" is not a valid ${what} name: use English letters, digits and underscores, starting with a letter.`);
  if (RESERVED.has(name)) throw new Error(`"${name}" is a reserved word in App Inventor.`);
}

// Components that only work inside one particular kind of parent.
const ONLY_IN: Record<string, string[]> = {
  Ball: ['Canvas'], ImageSprite: ['Canvas'],
  ChartData2D: ['Chart'], Trendline: ['Chart'],
  FeatureCollection: ['Map'],
  Marker: ['Map', 'FeatureCollection'], Circle: ['Map', 'FeatureCollection'], LineString: ['Map', 'FeatureCollection'],
  Polygon: ['Map', 'FeatureCollection'], Rectangle: ['Map', 'FeatureCollection'],
};

function checkPlacement(type: string, parent: Component, catalog: Catalog): void {
  if (type === 'Form') throw new Error('Use add_screen to add a screen.');
  const only = Object.hasOwn(ONLY_IN, type) ? ONLY_IN[type] : undefined;
  if (only) {
    if (!only.includes(parent.$Type)) throw new Error(`${type} must be placed in a ${only.join(' or ')}, not in ${parent.$Name} (${parent.$Type}).`);
  } else if (catalog.get(type)?.nonVisible) {
    if (parent.$Type !== 'Form') throw new Error(`${type} is non-visible, so its parent must be the screen.`);
  } else if (parent.$Type !== 'Form' && !parent.$Type.endsWith('Arrangement')) {
    throw new Error(`${parent.$Name} (${parent.$Type}) cannot contain a ${type}.`);
  }
}

export interface AddComponent {
  type: string;
  name?: string | undefined;
  parent?: string | undefined;
  index?: number | undefined;
  properties?: Record<string, PropertyValue> | undefined;
}

export function addComponent(design: ScreenDesign, spec: AddComponent, catalog: Catalog): Component {
  const info = catalog.get(spec.type);
  if (!info) throw new Error(`Unknown component type "${spec.type}".${suggest(spec.type, catalog.types())}`);
  const all = [...walkComponents(design.Properties)].map((h) => h.component);
  const names = new Set(all.map((c) => c.$Name));
  let name = spec.name;
  if (name === undefined) for (let i = 1; names.has((name = spec.type + i)); i++);
  checkComponentName(name!);
  if (names.has(name!)) throw new Error(`A component named "${name}" already exists on ${design.Properties.$Name}.`);

  const parent = spec.parent ? findComponent(design, spec.parent).component : design.Properties;
  checkPlacement(spec.type, parent, catalog);
  const uuids = new Set(all.map((c) => String(c.Uuid)));
  let uuid: string;
  do uuid = String(randomInt(-(2 ** 31), 2 ** 31)); while (uuids.has(uuid));
  const component: Component = { $Name: name!, $Type: spec.type, $Version: String(info.version), Uuid: uuid };
  setProperties(component, spec.properties ?? {}, catalog, parent.$Type);
  insert(parent, component, spec.index);
  return component;
}

function insert(parent: Component, child: Component, index?: number): void {
  const siblings = (parent.$Components ??= []);
  siblings.splice(index ?? siblings.length, 0, child);
}

export function removeComponent(design: ScreenDesign, name: string): Component {
  const { component, parent } = findComponent(design, name);
  if (!parent) throw new Error('The screen itself cannot be deleted here. Use delete_screen.');
  parent.$Components = parent.$Components!.filter((c) => c !== component);
  if (!parent.$Components.length) delete parent.$Components;
  return component;
}

export function moveComponent(design: ScreenDesign, name: string, parentName: string | undefined, index: number | undefined, catalog: Catalog): void {
  const { component, parent } = findComponent(design, name);
  if (!parent) throw new Error('The screen itself cannot be moved.');
  const target = parentName ? findComponent(design, parentName).component : parent;
  if ([...walkComponents(component)].some((h) => h.component === target)) throw new Error(`${name} cannot be moved into itself.`);
  checkPlacement(component.$Type, target, catalog);
  removeComponent(design, name);
  if (target.$Type !== 'TableArrangement') { delete component.Row; delete component.Column; }
  insert(target, component, index);
}

/** Compact tree for the model: no versions, no UUIDs. */
export function describeTree(component: Component): Record<string, unknown> {
  const { $Name, $Type, $Version, $Components, Uuid, ...properties } = component;
  return {
    name: $Name,
    type: $Type,
    ...(Object.keys(properties).length && { properties }),
    ...($Components?.length && { children: $Components.map(describeTree) }),
  };
}
