// Design advice: a guide for the assistant, and hints about what will look bad in a design.
import { type Component, walkComponents } from './design.js';

/** Text colours are readable on the colours they are listed with; a test checks this. */
export const PALETTES = {
  rose: { suits: 'dating, beauty, gifts', primary: '#C2185B', onPrimary: '#FFFFFF', soft: '#FCE4EC', onSoft: '#AD1457', background: '#FFF8FA', surface: '#FFFFFF', text: '#2B2024', muted: '#75666B' },
  ocean: { suits: 'tools, finance, productivity', primary: '#1D5FD1', onPrimary: '#FFFFFF', soft: '#E3ECFC', onSoft: '#174CA8', background: '#F6F8FC', surface: '#FFFFFF', text: '#1B2430', muted: '#5D6878' },
  forest: { suits: 'health, nature, habits', primary: '#2E7D4F', onPrimary: '#FFFFFF', soft: '#E2F2E8', onSoft: '#1F6139', background: '#F6FAF7', surface: '#FFFFFF', text: '#1C2620', muted: '#5C6B62' },
  amber: { suits: 'food, shops, children', primary: '#B84A0E', onPrimary: '#FFFFFF', soft: '#FDEBDD', onSoft: '#97390A', background: '#FFFAF5', surface: '#FFFFFF', text: '#2C211A', muted: '#74655B' },
  night: { suits: 'music, games, video', primary: '#B9A5FF', onPrimary: '#21163F', soft: '#332B4D', onSoft: '#D9CEFF', background: '#14121B', surface: '#211E2B', text: '#F1EEF8', muted: '#ABA5BA' },
} as const;

export const DESIGN_GUIDE = `# Design guide

Think like a product designer before adding components. Wishes of the user always come first.

## Decide first
1. Who uses the screen, and what is the ONE thing they come to do? That gets the most space and the only filled button.
2. A mood in two words (calm and trustworthy, playful and warm). It decides the palette and the wording.
3. What can be left out? Show details on a second screen or panel.

## Colour
Use one palette and nothing else, plus #B3261E for errors. Aim for 60% background, 30% surface, 10% primary.
${Object.entries(PALETTES).map(([name, { suits, ...colours }]) => `- ${name} (${suits}): ${Object.entries(colours).map(([k, v]) => `${k} ${v}`).join(', ')}`).join('\n')}
Set the screen's BackgroundColor, PrimaryColor, PrimaryColorDark and AccentColor too. Text needs a contrast of at least 4.5:1 (3:1 from size 24). Never show a meaning by colour alone.

## Text
Four sizes are enough: 28 bold for the screen's heading, 20 bold for card titles, 16 for body text and buttons, 13 muted for hints. Show importance by weight and colour before size. Align longer text to the left; centre only short headings and empty states. Buttons name the action ("Save profile", not "OK").

## Space
Multiples of 8: 8 within a group, 16 between groups, 24 to 32 between sections, 16 at the left and right edge. Space separates better than lines and boxes. When unsure, add more.
App Inventor has no padding or margin. Build it:
- Page: HorizontalArrangement (Width fill) > Label spacer (Width 16, Text "") + VerticalArrangement "Content" (Width fill) + Label spacer (Width 16).
- Between components: Label with Text "", HasMargins false and a fixed Height (8, 16 or 24).
- Card: arrangement with BackgroundColor surface on the background colour, with the same spacers inside.

## Components
- Buttons: Shape rounded, Height 48 or more, Width fill. One filled button (primary, onPrimary) per screen; others soft with onSoft; least important ones in the background colour with primary text. Destructive actions are never the main button.
- Never leave the default grey button or the default list colours.
- Text boxes: a 13 muted label above, a Hint with an example, Height 48. NumbersOnly and PasswordTextBox where they fit.
- Lists: ListView with a main and a detail text, or with pictures; surface background, text and muted as colours.
- Navigation: 2 to 5 equal buttons at the bottom, the current one in primary, the others muted.
- Pictures: keep their proportions, the same size for the same kind. Emoji can serve as icons, at most one per item.
- Several views on one Screen: one arrangement each, switched by Visible. That is faster than changing Screens.

## Behaviour
- Empty states say what to do next. Waiting shows progress. Errors say how to fix the problem. Success is confirmed briefly (Notifier.ShowAlert).
- Moving things: set Left and Top inside an AbsoluteArrangement instead of redrawing a Canvas. Give every component in it both values in the designer, otherwise it is not shown. Later ones lie on top; a transparent Canvas (BackgroundColor #FFFFFF00) as the last one receives the gestures. Compute the position from the elapsed time; 150 to 300 ms is enough.
- Anything that can grow goes into a VerticalScrollArrangement. Use fill or percent, not fixed widths: phones differ.

## Check
Edits return designHints: fix them or have a reason not to. Then look at app_screen with screenshot: true and ask: Is the main action obvious in three seconds? Are edges and gaps consistent? Does anything touch the edge? Can something be removed?
`;

type Rgb = [number, number, number];
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** Undefined for default and transparent colours. */
const colour = (value: unknown): Rgb | undefined => {
  const m = /^&H([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})$/i.exec(String(value ?? ''));
  return m && m[1]!.toUpperCase() === 'FF' ? [parseInt(m[2]!, 16), parseInt(m[3]!, 16), parseInt(m[4]!, 16)] : undefined;
};

const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Contrast ratio as defined by WCAG, from 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const BUTTONS = new Set(['Button', 'ListPicker', 'ImagePicker', 'ContactPicker', 'DatePicker', 'TimePicker', 'PhoneNumberPicker']);
const INPUTS = new Set(['TextBox', 'PasswordTextBox']);
const FILL = '-2';

/** What will probably look bad or be hard to use. Only advice: designs with such hints still work. */
export function designHints(screen: Component): string[] {
  const parents = new Map<Component, Component | undefined>();
  for (const { component, parent } of walkComponents(screen)) parents.set(component, parent);
  const above = (c: Component) => {
    const list: Component[] = [];
    for (let p = parents.get(c); p; p = parents.get(p)) list.push(p);
    return list;
  };
  const unplaced = [...parents].filter(([c, p]) => p?.$Type === 'AbsoluteArrangement' && (c.Left === undefined || c.Top === undefined)).map(([c]) => c.$Name);
  const found = { contrast: [] as string[], small: [] as string[], plain: [] as string[], edge: [] as string[] };
  const sizes = new Set<number>();
  for (const c of parents.keys()) {
    const button = BUTTONS.has(c.$Type);
    const input = INPUTS.has(c.$Type);
    if (!button && !input && c.$Type !== 'Label') continue;
    const spacer = c.$Type === 'Label' && !c.Text && (c.Height !== undefined || c.Width !== undefined) && c.FontSize === undefined;
    if (spacer || c.Image) continue;
    const size = Number(c.FontSize ?? 14);
    sizes.add(size);

    if (button && !colour(c.BackgroundColor) && !/^&H00/i.test(String(c.BackgroundColor ?? ''))) found.plain.push(c.$Name);
    else if (!above(c).some((p) => p.Image || p.BackgroundImage)) {
      const behind = [c, ...above(c)].map((p) => colour(p.BackgroundColor)).find(Boolean) ?? WHITE;
      const ratio = contrast(colour(c.TextColor) ?? BLACK, behind);
      if (ratio < (size >= 24 || (size >= 19 && c.FontBold === 'True') ? 3 : 4.5)) found.contrast.push(`${c.$Name} (${ratio.toFixed(1)}:1)`);
    }
    const height = Number(c.Height ?? -1);
    if (button && height >= 0 && height < 44) found.small.push(c.$Name);

    // Full width all the way up means that nothing keeps it away from the edge.
    const line = [c, ...above(c).slice(0, -1)];
    const beside = line.some((x) => /^Horizontal/.test(parents.get(x)!.$Type) || parents.get(x)!.$Type === 'AbsoluteArrangement' || parents.get(x)!.$Type === 'TableArrangement');
    if (!beside && line.every((x) => x.Width === FILL) && (input || button || !['1'].includes(String(c.TextAlignment ?? '0')))) found.edge.push(c.$Name);
  }
  const names = (list: string[]) => list.slice(0, 8).join(', ') + (list.length > 8 ? ` and ${list.length - 8} more` : '');
  return [
    ...unplaced.length ? [`Not shown until both Left and Top are set, because it is in an AbsoluteArrangement: ${names(unplaced)}.`] : [],
    ...found.contrast.length ? [`Hard to read, the contrast should be at least 4.5:1: ${names(found.contrast)}.`] : [],
    ...found.small.length ? [`Too low to tap comfortably, use a Height of 48: ${names(found.small)}.`] : [],
    ...found.plain.length ? [`Default grey look, choose colours from the palette: ${names(found.plain)}.`] : [],
    ...found.edge.length ? [`Touches the edges of the screen, put 16 wide spacers beside it: ${names(found.edge)}.`] : [],
    ...sizes.size > 5 ? [`${sizes.size} different font sizes (${[...sizes].sort((a, b) => a - b).join(', ')}); four are enough.`] : [],
  ];
}
