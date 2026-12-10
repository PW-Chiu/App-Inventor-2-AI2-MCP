// Applies changes to a project that is open in the App Inventor editor, step by step and without
// reloading the page. Components go in and out through the designer's own cut and paste, blocks
// through Blockly. App Inventor then saves them itself, as if the user had made them.
//
// Nothing here has to be perfect: the caller compares what App Inventor saved with what was wanted.
import type { Page } from 'playwright-core';
import { parseDesign } from './design.js';
import { parseXml, serializeXml, type Xml } from './xml.js';

/** A step in the designer. `after` is the sibling to insert behind; without it, the component goes to the end. */
export type DesignStep =
  | { op: 'screen'; properties: Record<string, string> }
  | { op: 'cut'; name: string; type: string }
  | { op: 'paste'; name: string; type: string; parent?: string; after?: string; json: string };

type Json = Record<string, unknown>;
const children = (c: Json): Json[] => (c.$Components as Json[] | undefined) ?? [];
const name = (c: Json) => String(c.$Name);
const own = (c: Json): Record<string, string> => Object.fromEntries(Object.entries(c).filter(([k]) => !k.startsWith('$') && k !== 'Uuid').sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, String(v)] as const));
const sameOwn = (a: Json, b: Json) => a.$Type === b.$Type && JSON.stringify(own(a)) === JSON.stringify(own(b));

/** A text that is equal for designs App Inventor treats alike. Hidden components have no position among the visible ones. */
function canonicalDesign(c: Json, hidden: (type: string) => boolean): unknown {
  const all = children(c);
  return [c.$Name, c.$Type, own(c), all.filter((x) => !hidden(String(x.$Type))).map((x) => canonicalDesign(x, hidden)),
    all.filter((x) => hidden(String(x.$Type))).sort((a, b) => (name(a) < name(b) ? -1 : 1)).map((x) => canonicalDesign(x, hidden))];
}

export const sameDesign = (a: Json, b: Json, hidden: (type: string) => boolean): boolean =>
  JSON.stringify(canonicalDesign(a, hidden)) === JSON.stringify(canonicalDesign(b, hidden));

export type Defaults = Record<string, Record<string, string>>;

/**
 * Leaves out what App Inventor leaves out as well: properties with their default value. ActionBar
 * goes too, because App Inventor derives it from the theme when it is missing.
 */
export function plainDesign(c: Json, defaults: Defaults): Json {
  const usual = defaults[String(c.$Type)] ?? {};
  const kept = Object.entries(c).filter(([k, v]) => k !== '$Components' && usual[k] !== String(v) && !(c.$Type === 'Form' && k === 'ActionBar')
    // The page fills this in by itself, with a value other than the default it lists.
    && !(c.$Type === 'Spreadsheet' && k === 'ApplicationName' && v === 'MIT App Inventor'));
  return { ...Object.fromEntries(kept), ...(children(c).length && { $Components: children(c).map((x) => plainDesign(x, defaults)) }) };
}

export const designRoot = (source: string): Json => parseDesign(source).Properties;

/** The steps that turn one plain design into the other, or undefined if the designer cannot do it this way. */
export function designSteps(before: Json, after: Json, hidden: (type: string) => boolean, defaults: Defaults): DesignStep[] | undefined {
  const was = own(before);
  const now = own(after);
  for (const k of Object.keys(was)) {
    const usual = defaults.Form?.[k];
    if (k in now) continue;
    if (usual === undefined) return undefined;
    now[k] = usual;
  }
  const cuts: DesignStep[] = [];
  const pastes: DesignStep[] = [];
  const walk = (old: Json, wanted: Json, parent?: string) => {
    const left = children(old);
    const kept = new Set<string>();
    const visible = children(wanted).filter((c) => !hidden(String(c.$Type)));
    const same = (c: Json) => left.find((o) => name(o) === name(c) && sameOwn(o, c));
    // Keep components while their order holds. Nothing can be inserted before the first one, so
    // if that one is new, all its visible siblings are made again.
    let last = -1;
    if (visible[0] && same(visible[0])) {
      for (const c of visible) {
        const at = left.findIndex((o) => o === same(c));
        if (at > last) { kept.add(name(c)); last = at; }
      }
    }
    for (const c of children(wanted)) if (hidden(String(c.$Type)) && same(c)) kept.add(name(c));
    for (const o of left) if (!kept.has(name(o))) cuts.push({ op: 'cut', name: name(o), type: String(o.$Type) });
    let previous: string | undefined;
    for (const c of children(wanted)) {
      const isHidden = hidden(String(c.$Type));
      if (kept.has(name(c))) walk(same(c)!, c, name(c));
      else pastes.push(...pasteTree(c, parent, isHidden ? undefined : previous));
      if (!isHidden) previous = name(c);
    }
  };
  // Arrangements go in empty and are then filled, so that the user can follow. In large changes,
  // small arrangements such as the rows of a list go in complete, because each step takes time.
  const size = (c: Json): number => children(c).reduce((sum, x) => sum + size(x), 1);
  const added = size(after) - size(before);
  const group = added > 25 ? Math.max(12, added / 12) : 1;
  const pasteTree = (c: Json, parent?: string, after?: string): DesignStep[] => {
    const complete = size(c) <= group;
    const { $Components: inner, ...rest } = c;
    const step: DesignStep = { op: 'paste', name: name(c), type: String(c.$Type), json: JSON.stringify(complete ? c : rest), ...(parent && { parent }), ...(after && { after }) };
    if (complete) return [step];
    let previous: string | undefined;
    return [step, ...((inner as Json[] | undefined) ?? []).flatMap((x) => {
      const steps = pasteTree(x, name(c), previous);
      previous = name(x);
      return steps;
    })];
  };
  walk(before, after);
  const changed = Object.fromEntries(Object.entries(now).filter(([k, v]) => was[k] !== v));
  return [...Object.keys(changed).length ? [{ op: 'screen' as const, properties: changed }] : [], ...cuts, ...pastes];
}

/** Compares blocks regardless of formatting, positions, ids, namespaces and the order of a block's sockets. */
function canonicalBlocks(el: Xml): unknown {
  const skip = new Set(['xmlns', 'id', 'x', 'y']);
  const tag = el.tag.replace(/^.*:/, '');
  // App Inventor adds <mutation mode="SPLIT"> to text_split, which only repeats its OP field.
  const repeated = (c: Xml) => el.attrs.type === 'text_split' && /(^|:)mutation$/.test(c.tag) && Object.keys(c.attrs).every((k) => k === 'mode' || k === 'xmlns');
  const children = el.children.filter((c) => !repeated(c)).map(canonicalBlocks);
  // Sockets and fields have names, so App Inventor may save them in another order than it loaded them.
  if (tag === 'block') children.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  return [tag, Object.entries(el.attrs).filter(([k]) => !skip.has(k)).sort(([a], [b]) => (a < b ? -1 : 1)), children, el.children.length ? '' : el.text];
}

const tops = (source: string): Xml[] => (source.trim() ? parseXml(source).children.filter((c) => c.tag !== 'yacodeblocks') : []);

export const sameBlocks = (a: string, b: string): boolean => {
  const list = (s: string) => JSON.stringify(tops(s).map((t) => JSON.stringify(canonicalBlocks(t))).sort());
  return list(a) === list(b);
};

const allBlocks = (el: Xml): Xml[] => [...el.tag.replace(/^.*:/, '') === 'block' ? [el] : [], ...el.children.flatMap(allBlocks)];
const fieldOf = (b: Xml, field: string) => b.children.find((c) => c.attrs.name === field)?.text;
/** The name of the procedure that a top-level block defines. */
const defined = (b: Xml) => (b.attrs.type?.startsWith('procedures_def') ? fieldOf(b, 'NAME') : undefined);
const called = (b: Xml) => new Set(allBlocks(b).filter((x) => x.attrs.type?.startsWith('procedures_call')).map((x) => fieldOf(x, 'PROCNAME')));

/**
 * The top-level blocks to have in the workspace. Those marked `same` can stay if they are still there.
 * Removing a procedure spoils all calls of it, so the blocks that call a changed one are made again,
 * directly or through others. Called procedures come before those that call them.
 */
export function wantedBlocks(before: string, after: string): { id: string; xml: string; same: boolean }[] {
  const compare = (b: Xml) => JSON.stringify(canonicalBlocks(b));
  const old = tops(before);
  const oldById = new Map(old.map((b) => [b.attrs.id, compare(b)]));
  const list = tops(after).map((b) => ({ b, name: defined(b), calls: called(b), same: !!b.attrs.id && oldById.get(b.attrs.id) === compare(b) }));
  const kept = new Set(list.filter((x) => x.same).map((x) => x.b.attrs.id));
  const gone = new Set(old.filter((b) => !kept.has(b.attrs.id)).map(defined).filter((n) => n !== undefined));
  for (let again = true; again;) {
    again = false;
    for (const x of list) {
      if (!x.same || ![...x.calls].some((n) => gone.has(n!))) continue;
      x.same = false;
      if (x.name !== undefined) gone.add(x.name);
      again = true;
    }
  }
  const ordered = new Set<(typeof list)[number]>();
  const visiting = new Set<(typeof list)[number]>();
  const visit = (x: (typeof list)[number]) => {
    if (visiting.has(x)) return; // Procedures may call each other.
    visiting.add(x);
    for (const y of list) if (y.name !== undefined && x.calls.has(y.name)) visit(y);
    ordered.add(x);
  };
  list.forEach(visit);
  return [...ordered].map(({ b, same }) => ({ id: b.attrs.id ?? '', xml: serializeXml(b), same }));
}

// --- in the page

/** Adds the helpers below to the page. They are replaced each time, because the page can outlive this program. */
async function install(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = globalThis as any;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const visible = (e: Element | null | undefined) => !!e && (e as HTMLElement).getClientRects().length > 0;
    const press = (e: Element) => { for (const t of ['mouseover', 'mousedown', 'mouseup', 'click']) e.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, button: 0 })); };
    const clipboard = (type: string, data?: unknown) => {
      const d = new DataTransfer();
      if (data !== undefined) d.setData('application/json', JSON.stringify(data));
      document.body.dispatchEvent(new ClipboardEvent(type, { clipboardData: d, bubbles: true, cancelable: true }));
      return d.getData('application/json');
    };
    /** The component tree starts with the screen. The page has other trees for the blocks and the media. */
    const tree = () => {
      const screen = w.Blockly.common.getMainWorkspace().formName.replace(/^\d+_/, '');
      return [...document.querySelectorAll('.gwt-Tree')].find((t) => visible(t) && t.querySelector('[role=treeitem]')?.textContent?.trim() === screen);
    };
    /** The label of a component in the tree, or of the screen. */
    const item = (component?: string): Element | undefined => {
      const at = component === undefined ? tree() : tree()?.querySelector(`[data-name="${CSS.escape(component)}"]`);
      return (at?.matches('[role=treeitem]') ? at : at?.querySelector('[role=treeitem]')) ?? undefined;
    };
    /** Names of the selected components. Afterwards, pasting goes next to the selected component, not into it. */
    const selected = () => (JSON.parse(clipboard('copy') || '{}').$components as any[] | undefined)?.map((c) => c.$Name).join();
    /** Selects a component, or the screen. This must not pause, or the user could select something else before the next step. */
    const select = (component?: string) => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      getSelection()?.removeAllRanges();
      // The tree ignores a click on the item it selected last, even if the designer has moved on.
      const other = [...tree()?.querySelectorAll('[role=treeitem]') ?? []].find((x) => x !== item(component));
      if (other) press(other);
      const e = item(component); // The tree may have been drawn again.
      if (e) press(e);
    };
    /** Selects a component and makes sure of it. The designer may still be busy with the previous step. */
    const choose = async (component: string) => {
      for (let i = 0; i < 40; i++) {
        select(component);
        if (selected() === component) return;
        await sleep(50);
      }
      throw new Error(`${component} could not be selected.`);
    };
    let pointer = document.getElementById('appinventor-mcp-pointer') ?? undefined;
    /** A picture of a mouse pointer. It shows what is happening and does not click anything. */
    const move = async (to: Element | DOMRect | null | undefined, ms: number, label = '') => {
      if (!to || ms < 40) return;
      const r = to instanceof DOMRect ? to : to.getBoundingClientRect();
      if (!pointer) {
        pointer = document.createElement('div');
        pointer.id = 'appinventor-mcp-pointer';
        pointer.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;will-change:transform';
        pointer.innerHTML = '<svg width="26" height="30" viewBox="0 0 26 30"><path d="M3 2v21l5.5-5 4 9 4-2-4-8.500H20z" fill="#111" stroke="#fff" stroke-width="2"/></svg><span style="position:absolute;left:22px;top:20px;background:#1976d2;color:#fff;font:13px sans-serif;padding:3px 8px;border-radius:4px;white-space:nowrap"></span>';
        pointer.style.transform = `translate(${innerWidth / 2}px,${innerHeight / 2}px)`;
        document.body.append(pointer);
        pointer.getBoundingClientRect();
      }
      const tag = pointer.querySelector('span')!;
      tag.textContent = label;
      tag.style.display = label ? '' : 'none';
      pointer.style.transition = `transform ${ms}ms ease-in-out`;
      const within = (v: number, max: number) => Math.max(5, Math.min(max - 30, v));
      pointer.style.transform = `translate(${within(r.left + Math.min(r.width / 2, 60), innerWidth)}px,${within(r.top + r.height / 2, innerHeight)}px)`;
      await sleep(ms);
    };
    const done = () => { pointer?.remove(); pointer = undefined; };
    w.appInventorMcp = { sleep, visible, press, clipboard, select, choose, item, move, done };
  });
}

/** Shows the designer or the blocks of the current screen. */
export async function showView(page: Page, view: 'designer' | 'blocks'): Promise<void> {
  await install(page);
  await page.evaluate(async (wanted) => {
    const w = globalThis as any;
    const { visible, press, move, sleep } = w.appInventorMcp;
    const showing = () => (visible(w.Blockly.common.getMainWorkspace().getParentSvg()) ? 'blocks' : 'designer');
    if (showing() === wanted) return;
    // The toolbar starts with the screen menu and ends with "Designer" and "Blocks".
    const form = w.Blockly.common.getMainWorkspace().formName.replace(/^\d+_/, '');
    const all = [...document.querySelectorAll<HTMLElement>('.ode-TextButton')].filter(visible);
    const menu = all.find((e) => e.innerText.includes('▾') && e.innerText.replace('▾', '').trim() === form);
    let bar = menu?.parentElement;
    const inside = () => all.filter((e) => bar!.contains(e));
    while (bar && inside().length < 6) bar = bar.parentElement;
    const button = bar && inside().at(wanted === 'designer' ? -2 : -1);
    if (!button) throw new Error('The Designer and Blocks buttons were not found.');
    await move(button, 350);
    press(button);
    for (let i = 0; showing() !== wanted; i++) {
      if (i === 40) throw new Error(`The ${wanted} view did not open.`);
      await sleep(50);
    }
    await sleep(100);
  }, view);
}

/** What the designer holds now, including changes that are not saved yet. The designer must be showing. */
export async function readDesign(page: Page): Promise<Json> {
  await install(page);
  const text = await page.evaluate(async () => {
    const { item, select, clipboard, sleep } = (globalThis as any).appInventorMcp;
    for (let i = 0; i < 40; i++) {
      if (item()) {
        select();
        const data = clipboard('copy');
        if (data && JSON.parse(data).$components?.[0]?.$Type === 'Form') return data as string;
      }
      await sleep(50);
    }
    return undefined;
  });
  if (!text) throw new Error('The designer could not be read.');
  return (JSON.parse(text) as { $components: Json[] }).$components[0]!;
}

/** The default values of all designer properties, as the page knows them. */
export const readDefaults = (page: Page): Promise<Defaults> => page.evaluate(() => {
  const types = (globalThis as any).Blockly.common.getMainWorkspace().getComponentDatabase().types_ as Record<string, any>;
  return Object.fromEntries(Object.entries(types).map(([type, t]) => [type,
    Object.fromEntries((t.componentInfo?.properties ?? []).map((p: any) => [p.name, String(p.defaultValue ?? '')]))]));
});

export const readBlocks = (page: Page, form: string): Promise<string> => page.evaluate((f) => {
  const B = (globalThis as any).Blockly;
  return B.Workspace.getAll().find((w: any) => w.formName === f && w.loadComplete).saveBlocksFile() as string;
}, form);

/** Milliseconds per step: slow enough to follow, but long changes are shown faster. */
const pace = (steps: number) => Math.max(0, Math.min(600, Math.floor(12_000 / Math.max(1, steps))));

/** Sets whether the designer shows hidden components, and returns how it was before. */
const showHidden = (page: Page, show: boolean): Promise<boolean> => page.evaluate((wanted) => {
  const box = [...document.querySelectorAll<HTMLInputElement>('.ode-SimpleFormDesigner > .gwt-CheckBox input')].find((e) => e.getClientRects().length);
  const before = box?.checked ?? wanted;
  if (before !== wanted) box!.click();
  return before;
}, show);

export async function applyDesign(page: Page, steps: DesignStep[]): Promise<void> {
  await install(page);
  // While they are not shown, nothing can be inserted after hidden components.
  const before = await showHidden(page, true);
  try {
    await placeComponents(page, steps);
  } finally {
    if (!before) await showHidden(page, false);
  }
}

async function placeComponents(page: Page, steps: DesignStep[]): Promise<void> {
  for (const step of steps) {
    await page.evaluate(async ([s, ms]) => {
      const w = globalThis as any;
      const { item, clipboard, select, choose, move, sleep } = w.appInventorMcp;
      const ready = async (component?: string) => {
        for (let i = 0; i < 60; i++) {
          const e = item(component);
          if (e) return e as Element;
          await sleep(50);
        }
        throw new Error(`${component ?? 'The screen'} is not in the component tree.`);
      };
      const phone = document.querySelector('.ode-SimpleMockForm');
      if (s.op === 'screen') {
        const root = await ready();
        await move(root, ms / 2, Object.keys(s.properties).join(', '));
        select();
        clipboard('paste', { $components: [{ $Type: 'Form', ...s.properties, $Components: [] }], $blocks: [] });
      } else if (s.op === 'cut') {
        await move(await ready(s.name), ms / 2, `✕ ${s.name}`);
        await choose(s.name);
        clipboard('cut');
        for (let i = 0; item(s.name); i++) {
          if (i === 60) throw new Error(`${s.name} was not removed.`);
          await sleep(50);
        }
      } else {
        const target = s.after ?? s.parent;
        await ready(target);
        const title = w.Blockly.common.getMainWorkspace().getComponentDatabase?.()?.getInternationalizedComponentType?.(s.type) ?? s.type;
        const source = [...document.querySelectorAll('[role=listitem]')].find((e) => e.getAttribute('aria-label') === title && e.getClientRects().length);
        await move(source ?? document.querySelector('.ode-PaletteCategory'), ms * 0.35);
        await move(phone, ms * 0.35, s.name);
        await ready(target);
        if (target) await choose(target);
        if (!s.after) select(target); // Into it, not next to it.
        clipboard('paste', { $components: [JSON.parse(s.json)], $blocks: [] });
        await move(await ready(s.name), ms * 0.3, s.name);
      }
      await sleep(30);
    }, [step, pace(steps.length)] as const);
  }
}

/** Makes the workspace of the current screen contain exactly the wanted blocks. */
export async function applyBlocks(page: Page, form: string, wanted: { id: string; xml: string; same: boolean }[]): Promise<void> {
  await install(page);
  await page.evaluate(async ([f, list]) => {
    const w = globalThis as any;
    const B = w.Blockly;
    const { move, sleep } = w.appInventorMcp;
    const ws = B.common.getMainWorkspace();
    if (ws.formName !== f) throw new Error('Another screen is showing.');
    const dom = (xml: string) => B.utils.xml.textToDom(`<xml xmlns="https://developers.google.com/blockly/xml">${xml}</xml>`).firstElementChild as Element;
    const ids = (e: Element) => [e, ...e.querySelectorAll('block')].map((b) => b.getAttribute('id'));
    const complete = (b: any, e: Element) => {
      const there = new Set(b.getDescendants(false).map((d: any) => d.id));
      const needed = ids(e);
      return there.size === needed.length && needed.every((i) => there.has(i));
    };
    const keep = new Set(list.filter((x) => { const b = ws.getBlockById(x.id); return x.same && b && !b.getParent() && complete(b, dom(x.xml)); }).map((x) => x.id));
    const add = list.filter((x) => !keep.has(x.id));
    // Definitions first, because the other blocks refer to them.
    const rank = (x: { xml: string }) => (/^<block[^>]*type="global_declaration"/.test(x.xml) ? 0 : /^<block[^>]*type="procedures_def/.test(x.xml) ? 1 : 2);
    add.sort((a, b) => rank(a) - rank(b));
    const total = add.reduce((n, x) => n + ids(dom(x.xml)).length, 0);
    const ms = Math.min(260, Math.floor(12_000 / Math.max(1, total)));

    B.Events.setGroup(true); // The user can undo this in one go.
    try {
      // Callers first: a call whose procedure disappears would drop its arguments as loose blocks.
      const place = new Map(list.map((x, i) => [x.id, i]));
      const order = (b: any) => place.get(b.id) ?? (/^procedures_def/.test(b.type) ? -1 : list.length);
      const doomed: any[] = ws.getTopBlocks(false).filter((b: any) => !keep.has(b.id));
      for (const b of doomed.sort((a, z) => order(z) - order(a))) b.dispose(false);
      for (const x of add) {
        const e = dom(x.xml);
        const b = B.Xml.domToBlock(e, ws);
        if (e.hasAttribute('x')) b.moveBy(Number(e.getAttribute('x')), Number(e.getAttribute('y')));
        // The whole stack is in place now. Only its appearance is played back, block by block.
        const parts: any[] = b.getDescendants(true);
        try {
          for (const p of parts) p.getSvgRoot().style.opacity = '0';
          await sleep(20); // Blockly draws new blocks in the next frame.
          ws.centerOnBlock?.(b.id);
          for (const p of parts) {
            if (p.disposed) continue;
            if (ms >= 40) await move(p.getSvgRoot(), ms);
            p.getSvgRoot().style.opacity = '';
          }
        } finally {
          for (const p of parts) if (!p.disposed) p.getSvgRoot().style.opacity = '';
        }
      }
    } finally {
      B.Events.setGroup(false);
    }
  }, [form, wanted] as const);
}

export const hidePointer = (page: Page): Promise<void> => page.evaluate(() => { (globalThis as any).appInventorMcp?.done(); });
