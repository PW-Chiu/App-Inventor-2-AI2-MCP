// Design advice: a guide for the assistant, and hints about what will look bad in a design.
import { type Component, walkComponents } from './design.js';
import { DEFAULT_SAMPLE, type StyleName, STYLES, artCap, artInset, exampleScreen, getStyle, styleNames } from './styles.js';

/** How to design, without the parts that depend on the style. */
const GUIDE = `# Design guide

Think like a product designer. Wishes of the user always come first, and an existing brand or style of the app stays unless the user wants a new one.

## Direction, before adding components
Write these down for yourself:
1. Product: what the app does, for whom, and the ONE thing people come to this screen to do. That gets the most space and the only filled button.
2. World: the place or material the app belongs to (a kitchen, a trail map, a record shop). It decides the symbol, the picture and the words.
3. One memorable thing per screen: a picture, a big number, a chart. Everything around it stays quiet.
Test: cover the app's name. If the screen could just as well be a bank or a fitness app, it is not designed yet.

## What makes an app look generated
- Violet or blue-to-pink gradients, glow, gradient text, shiny blobs, glass on everything.
- Emoji as icons or decoration. Draw real icons with draw_assets, all in one size and colour.
- Every row in its own identical card, cards in cards, a coloured tile behind every icon (unless the style asks for it).
- Headings such as "Welcome back!", "Overview" or "Quick actions". A heading names what is here: the date, the place, the number.
- Filler: subtitles that repeat the title, invented numbers, exclamation marks, "seamless", "unlock". Every text must tell the user something.
- The same gap everywhere, so that nothing belongs together.

## Text
Four or five sizes: the style's heading size (bold), 16 bold for titles and buttons, 16 for body text, 13 muted for details. Show importance by weight and colour before size. Align lists and longer text to the left. Buttons name the action ("Save profile", not "OK"). Chinese: no italics, full-width punctuation (，。「」), no full stop after headings and buttons.

## Space
Multiples of 4: 4 to 8 within a group, 12 to 16 between groups, 24 to 32 between sections, 20 at the left and right edge. Same things have the same size, and icons and texts of a list start on the same line.
App Inventor has no padding or margin. Use Labels with Text "", HasMargins false and a fixed Width or Height as spacers, as in the example.

## Building it in App Inventor
- The components are flat boxes. Depth, shapes, rounded cards and icons come from pictures: draw_assets makes them in the chosen style, and arrangements and buttons show them through their Image property, stretched to their size. Draw each at the size it is shown at (the width for a 384 wide screen), and give the component a fixed Height.
- Screens differ in width, so anything round would be distorted. Cards and fields therefore consist of three slices (part left, middle, right): Images with a fixed width at both ends, and between them an arrangement with the middle slice, which takes the content. Subjects such as the hero's symbol are Images of their own with a fixed size. Keep ScreenOrientation portrait.
- Arrangements on top of a picture or a coloured ground need BackgroundColor #FFFFFF00 (transparent).
- Text boxes: a field in three slices like a card (Height 52 plus twice the inset), with the TextBox (BackgroundColor #FFFFFF00, Width fill) in the middle. Above it a 13 muted label; a Hint with an example.
- Lists that grow: ListView with ElementColor surface, ElementCornerRadius, ElementMarginsWidth and the style's text colours, or a VerticalScrollArrangement with a fixed number of rows that blocks fill and hide. A card picture has a fixed height, so it does not suit content of unknown length.
- Buttons and everything that can be tapped are at least 48 high. One button picture per screen, others button-soft. Destructive actions are never the main button.
- Navigation: 2 to 5 tabs at the bottom, as in the example. Blocks switch the pictures and text colours; draw both tab and tab-active for each.
- Several views on one Screen: one arrangement each, switched by Visible. That is faster than changing Screens.
- Moving things: set Left and Top inside an AbsoluteArrangement instead of redrawing a Canvas. Give every component in it both values in the designer, otherwise it is not shown. Later ones lie on top; a transparent Canvas as the last one receives the gestures. 150 to 300 ms is enough.
- Use fill, not fixed widths. Anything that can grow goes into a VerticalScrollArrangement.

## Behaviour
Empty states say what to do next. Waiting shows progress. Errors say what happened and how to fix it. Success is confirmed briefly. Text needs a contrast of at least 4.5:1 (3:1 from size 24), and no meaning is shown by colour alone.

## Check
Edits return designHints: fix them or have a reason not to. Then look at app_screen with screenshot: true. Is the main action obvious in three seconds? Are edges and gaps consistent? Could this be any other app? What can be removed?
`;

const COLOURS = ['background', 'surface', 'text', 'muted', 'primary', 'onPrimary', 'soft', 'onSoft', 'onHero'] as const;

const styleList = () => styleNames.map((n) => `- ${n}: ${STYLES[n].moods[0]}. Suits ${STYLES[n].suits}.`).join('\n');

export function designGuide(name?: StyleName, sample = DEFAULT_SAMPLE): string {
  if (!name) return `${GUIDE}\n## Styles\nFor a new app or a redesign, call choose_style first. If the style is known, call design_guide again with it to get its colours, rules and an example.\n${styleList()}\n`;
  const s = getStyle(name);
  const { assets, screen, components } = exampleScreen(name, sample);
  return `${GUIDE}
## Style: ${name} (${s.moods[0]})
${s.rules}
Colours, use nothing else except #B3261E for errors${s.dark ? ' (#FFB4AB on this dark ground)' : ''}: ${COLOURS.map((c) => `${c} ${s[c]}`).join(', ')}.
Headings: size ${s.headingSize}, bold, FontTypeface ${s.headingFont}. Pictures of cards, buttons and fields have an inset of ${artInset(name)} on each side, included in their size. ${artCap(name) ? `The left and right slices of cards and fields are ${artCap(name)} wide, the middle one can be drawn 40 wide.` : 'This style needs no slices: cards and fields are one picture.'}
Keep this style on all screens of the app.

## Example screen
It shows how the parts fit together. Keep the construction, but arrange the content the way this app needs it: not every screen has a hero and three rows. For the main screen, consider replacing the symbol picture by a drawing of your own from the app's world (kind svg, same size, transparent, flat shapes in the style's colours).
1. draw_assets with style "${name}" and assets: ${JSON.stringify(assets)}
2. edit_components: ${JSON.stringify([{ op: 'set', name: 'Screen1', properties: screen }, ...components])}
`;
}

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
  const found = { emoji: [] as string[], contrast: [] as string[], small: [] as string[], plain: [] as string[], edge: [] as string[] };
  const sizes = new Set<number>();
  for (const c of parents.keys()) {
    const button = BUTTONS.has(c.$Type);
    const input = INPUTS.has(c.$Type);
    if (!button && !input && c.$Type !== 'Label') continue;
    const spacer = c.$Type === 'Label' && !c.Text && (c.Height !== undefined || c.Width !== undefined) && c.FontSize === undefined;
    if (spacer) continue;
    if (!input && /\p{Extended_Pictographic}/u.test(String(c.Text ?? ''))) found.emoji.push(c.$Name);
    if (c.Image) continue;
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
    ...found.emoji.length ? [`Emoji as decoration look generated, use icons from draw_assets: ${names(found.emoji)}.`] : [],
    ...found.small.length ? [`Too low to tap comfortably, use a Height of 48: ${names(found.small)}.`] : [],
    ...found.plain.length ? [`Default grey look, choose colours of the style: ${names(found.plain)}.`] : [],
    ...found.edge.length ? [`Touches the edges of the screen, put 16 wide spacers beside it: ${names(found.edge)}.`] : [],
    ...sizes.size > 5 ? [`${sizes.size} different font sizes (${[...sizes].sort((a, b) => a - b).join(', ')}); four are enough.`] : [],
  ];
}
