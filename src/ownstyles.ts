// Styles that the assistant designs from the user's own words, and the file they are kept in.
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { box, contrast, icon, leaf, luminance, rgb } from './shapes.js';
import { parseXml } from './xml.js';

/** Width that the hero picture is drawn for. */
export const HERO_WIDTH = 384;

const colour = z.string().regex(/^#[0-9a-f]{6}$/i, 'Use "#RRGGBB"');

export const ownStyleSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/, 'Use lower-case letters, digits and -').describe('Identifier, such as "tea-house"'),
  title: z.string().min(1).max(24).describe('Name shown to the user, in their language'),
  mood: z.string().min(1).max(60).describe('What it feels like, a few words in their language'),
  colours: z.object({
    background: colour, surface: colour.describe('Cards, fields and the bottom bar'), text: colour, muted: colour.describe('Details'),
    primary: colour.describe('Main button'), onPrimary: colour, soft: colour.describe('Second button, current tab'), onSoft: colour,
    onHero: colour.describe('Text on the hero picture'), line: colour.describe('Outlines, rules and hard shadows'),
  }),
  accents: z.array(colour).length(3).describe('Icons of the rows. Three times the same colour looks calmer'),
  headingFont: z.enum(['sans', 'serif', 'mono']),
  headingSize: z.number().int().min(24).max(40),
  corners: z.enum(['round', 'leaf', 'cut', 'scoop']).describe('cut: straight across. scoop: curved inwards like an old frame. leaf: two big, two small'),
  radius: z.number().int().min(0).max(28).describe('Size of the corners of cards; 0 for sharp ones'),
  buttonRadius: z.number().int().min(0).max(26).describe('26 makes pills'),
  outline: z.number().min(0).max(3).describe('Width of the outlines of cards and buttons'),
  shadow: z.enum(['none', 'soft', 'hard']).describe('hard: solid and offset, as in comics'),
  rows: z.enum(['together', 'cards', 'rules']).describe('List rows: together in one card, each in its own card, or only separated by rules'),
  badge: z.enum(['plain', 'tile', 'ring']).describe('Icons of the rows: bare, on a coloured tile, or in an outline'),
  align: z.enum(['left', 'centre']).describe('left: heading on the left, emblem on the right. centre: emblem above the heading'),
  heroHeight: z.number().int().min(160).max(260),
  hero: z.string().min(1).max(40_000).describe(`Your own drawing for the top of the screen, which gives the style its character: SVG elements without the <svg> around them, filling x 0 to ${HERO_WIDTH} and y 0 to heroHeight. Scenery or a pattern from the world the user described, in several layers. No text and no subject that only fits one app. Keep it calm behind the heading: x 20 to 256 at half height with align "left", the middle of the lower half with "centre"`),
  emblem: z.object({ shape: z.enum(['none', 'circle', 'square', 'diamond']), fill: colour, icon: colour }).describe('What is behind the icon of the app in the hero, and the colours'),
  rules: z.string().min(40).max(700).describe('In English: how to use this style on other screens, for an assistant that cannot see it. Where the strong colour belongs, what to avoid, the tone of the texts'),
});
export type OwnStyle = z.infer<typeof ownStyleSchema>;

/** Space that shadows need around cards, buttons and fields. */
export const ownInset = (s: OwnStyle): number => ({ none: 0, hard: 5, soft: 8 })[s.shadow];
export const ownCap = (s: OwnStyle): number => (s.rows === 'rules' ? 0 : Math.max(18, ownInset(s) + s.radius));
export const isDark = (s: OwnStyle): boolean => luminance(rgb(s.colours.background)) < 0.18;

const outlinePath = (shape: OwnStyle['corners'], w: number, h: number, radius: number): string => {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  if (!r) return `M0 0H${w}V${h}H0Z`;
  switch (shape) {
    case 'leaf': return leaf(w, h, r, r * 0.35);
    case 'cut': return `M${r} 0H${w - r}L${w} ${r}V${h - r}L${w - r} ${h}H${r}L0 ${h - r}V${r}Z`;
    case 'round': case 'scoop': {
      const turn = shape === 'round' ? 1 : 0;
      const arc = (x: number, y: number) => `A${r} ${r} 0 0 ${turn} ${x} ${y}`;
      return `M${r} 0H${w - r}${arc(w, r)}V${h - r}${arc(w - r, h)}H${r}${arc(0, h - r)}V${r}${arc(r, 0)}Z`;
    }
  }
};

export function ownSurface(s: OwnStyle, kind: 'card' | 'button' | 'button-soft' | 'field', w: number, h: number): string {
  const c = s.colours;
  const button = kind === 'button' || kind === 'button-soft';
  if (s.rows === 'rules' && !button) {
    const thick = Math.max(1, s.outline);
    return `<rect y="${kind === 'card' ? 0 : h - thick}" width="${w}" height="${thick}" fill="${c.line}"/>`;
  }
  const fill = kind === 'button' ? c.primary : kind === 'button-soft' ? c.soft : c.surface;
  const stroke = kind === 'field' ? Math.max(1.5, s.outline) : s.outline;
  const inset = ownInset(s);
  const start = (s.shadow === 'soft' ? inset : 0) + stroke / 2;
  const less = (s.shadow === 'soft' ? inset * 2 : inset) + stroke;
  const path = outlinePath(button && s.corners === 'leaf' ? 'round' : s.corners, w - less, h - less, button ? s.buttonRadius : kind === 'field' ? Math.min(s.radius, 16) : s.radius);
  const at = (d: number, rest: string) => `<path transform="translate(${start + d} ${start + d})" d="${path}" ${rest}/>`;
  const shadow = s.shadow === 'hard' ? at(inset, `fill="${c.line}" stroke="${c.line}" stroke-width="${stroke}"`)
    : s.shadow === 'soft' ? `<defs><filter id="b" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="3"/></filter></defs><path transform="translate(${start} ${start + 2})" d="${path}" fill="#000000" opacity="${isDark(s) ? 0.45 : 0.16}" filter="url(#b)"/>` : '';
  return `${shadow}${at(0, `fill="${fill}"${stroke ? ` stroke="${c.line}" stroke-width="${stroke}" stroke-linejoin="round"` : ''}`)}`;
}

/** The text colour or the card colour, whichever is easier to see on the given one. */
const glyphOn = (s: OwnStyle, ground: string) => [s.colours.text, s.colours.surface].sort((a, b) => contrast(rgb(b), rgb(ground)) - contrast(rgb(a), rgb(ground)))[0]!;

export function ownBadge(s: OwnStyle, w: number, symbol: string, tone: number): string {
  const accent = s.accents[tone % 3]!;
  const glyph = (c: string, share: number, stroke = 2) => icon(symbol, (w * (1 - share)) / 2, (w * (1 - share)) / 2, w * share, c, stroke);
  if (s.badge === 'plain') return glyph(accent, 0.62, 1.75);
  const stroke = s.badge === 'ring' ? Math.max(1.5, s.outline) : s.outline;
  const shape = `<path transform="translate(${stroke / 2} ${stroke / 2})" d="${outlinePath(s.corners, w - stroke, w - stroke, s.radius ? Math.max(8, s.radius * 0.7) : 0)}"`;
  return s.badge === 'ring' ? `${shape} fill="none" stroke="${accent}" stroke-width="${stroke}"/>${glyph(accent, 0.5)}`
    : `${shape} fill="${accent}"${stroke ? ` stroke="${s.colours.line}" stroke-width="${stroke}"` : ''}/>${glyph(glyphOn(s, accent), 0.54)}`;
}

export function ownEmblem(s: OwnStyle, w: number, h: number, symbol: string): string {
  const { shape, fill, icon: ink } = s.emblem;
  const centred = s.align === 'centre';
  const r = centred ? Math.min(w, h) / 2 - 2 : Math.min(42, w / 2 - 2);
  const x = centred ? w / 2 : w * 0.48;
  const y = centred ? h / 2 : h * 0.42;
  const edge = s.outline ? `stroke="${s.colours.line}" stroke-width="${s.outline}"` : '';
  const ground = shape === 'circle' ? `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${edge}/>`
    : shape === 'square' ? box(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, Math.min(s.radius, 20), `fill="${fill}" ${edge}`)
      : shape === 'diamond' ? `<path d="M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z" fill="${fill}" ${edge}/>` : '';
  const size = r * ({ none: 1.7, circle: 1.05, square: 1.1, diamond: 0.8 })[shape];
  return `${ground}${icon(symbol, x - size / 2, y - size / 2, size, ink, shape === 'none' ? 1.5 : 1.9)}`;
}

export function ownTab(s: OwnStyle, w: number, h: number, symbol: string, active: boolean): string {
  const at = (c: string) => icon(symbol, (w - 24) / 2, (h - 24) / 2, 24, c);
  if (!active) return at(s.colours.muted);
  const pill = Math.min(w, 56);
  const edge = s.outline / 2;
  return `${box((w - pill) / 2 + edge, edge, pill - s.outline, h - s.outline, s.buttonRadius, `fill="${s.colours.soft}"${s.outline ? ` stroke="${s.colours.line}" stroke-width="${s.outline}"` : ''}`)}${at(s.colours.onSoft)}`;
}

/** Where the heading and the line below it are, in the units of the hero. */
export function headingArea(s: OwnStyle): { x: number; y: number; width: number; height: number } {
  const height = s.headingSize * 1.25 + 26;
  return s.align === 'centre' ? { x: 72, y: s.heroHeight - 22 - height, width: HERO_WIDTH - 144, height } : { x: 20, y: (s.heroHeight - height - 22) / 2, width: 236, height };
}

/** What has to be changed before anybody sees the style. Texts on the hero are checked separately, in the finished picture. */
export function ownStyleProblems(s: OwnStyle): string[] {
  const c = s.colours;
  const problems: string[] = [];
  const need = (what: string, a: string, b: string, least: number) => {
    const ratio = contrast(rgb(a), rgb(b));
    if (ratio < least) problems.push(`${what}: contrast ${ratio.toFixed(1)}, needs ${least}`);
  };
  const ground = s.rows === 'rules' ? 'background' : 'surface';
  for (const [a, b] of [['onPrimary', 'primary'], ['onSoft', 'soft'], ['text', 'background'], ['text', 'surface'], ['muted', 'background'], ['muted', 'surface']] as const) need(`${a} on ${b}`, c[a], c[b], 4.5);
  s.accents.forEach((a, i) => (s.badge === 'tile' ? need(`icon on accent ${i + 1}`, glyphOn(s, a), a, 3) : need(`accent ${i + 1} on ${ground}`, a, c[ground], 3)));
  if (s.emblem.shape !== 'none') need('emblem icon on its fill', s.emblem.icon, s.emblem.fill, 3);
  if (s.align === 'centre' && headingArea(s).y < 84) problems.push(`heroHeight ${s.heroHeight} is too low for an emblem above a heading of size ${s.headingSize}; use at least ${Math.ceil(s.heroHeight + 84 - headingArea(s).y)}`);
  try {
    parseXml(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${s.hero}</svg>`);
    if (/<(text|svg|script|foreignObject|image)\b/i.test(s.hero)) problems.push('hero: do not use text, svg, script, foreignObject or image elements');
  } catch (e) {
    problems.push(`hero: ${(e as Error).message}`);
  }
  return problems;
}

interface Entry { style: OwnStyle; chosen: boolean }
/** Suggestions that nobody chose are dropped after this many newer ones. */
const DRAFTS = 24;

/** Remembers own styles, so that an app can be continued later and a style be used for other apps. */
export class OwnStyles {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly dataDir: string) {}
  private get file() { return path.join(this.dataDir, 'own-styles.json'); }

  private async read(): Promise<Entry[]> {
    let source: string;
    try {
      source = await fs.readFile(this.file, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw e;
    }
    return z.array(z.object({ style: ownStyleSchema, chosen: z.boolean() })).parse(JSON.parse(source));
  }

  private change(work: (entries: Entry[]) => Entry[]): Promise<void> {
    const next = this.queue.then(async () => {
      const entries = work(await this.read());
      await fs.mkdir(this.dataDir, { recursive: true });
      await fs.writeFile(`${this.file}.new`, JSON.stringify(entries));
      await fs.rename(`${this.file}.new`, this.file);
    });
    this.queue = next.catch(() => undefined);
    return next;
  }

  async find(name: string): Promise<OwnStyle | undefined> { return (await this.read()).find((e) => e.style.name === name)?.style; }
  /** Those that were used for an app, the latest first. */
  async chosen(): Promise<OwnStyle[]> { return (await this.read()).filter((e) => e.chosen).map((e) => e.style).reverse(); }

  suggest(styles: OwnStyle[]): Promise<void> {
    return this.change((entries) => {
      // Apps that were made with a chosen style must be able to get more pictures of the same kind.
      const taken = entries.filter((e) => e.chosen && styles.some((s) => s.name === e.style.name && JSON.stringify(s) !== JSON.stringify(e.style)));
      if (taken.length) throw new Error(`The user already has a style with this name: ${taken.map((e) => e.style.name).join(', ')}. Give the changed one another name.`);
      const fresh = styles.filter((s) => !entries.some((e) => e.chosen && e.style.name === s.name));
      const all = [...entries.filter((e) => !fresh.some((s) => s.name === e.style.name)), ...fresh.map((style) => ({ style, chosen: false }))];
      const old = new Set(all.filter((e) => !e.chosen).slice(0, -DRAFTS));
      return all.filter((e) => !old.has(e));
    });
  }

  choose(name: string): Promise<void> {
    return this.change((entries) => {
      const entry = entries.find((e) => e.style.name === name);
      return entry ? [...entries.filter((e) => e !== entry), { ...entry, chosen: true }] : entries;
    });
  }
}
