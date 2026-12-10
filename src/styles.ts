// Visual styles. App Inventor's components are flat boxes; depth, gradients, shapes and icons come
// from pictures that are drawn here as SVG and used as backgrounds of arrangements and buttons.
import { HERO_WIDTH, type OwnStyle, isDark, ownBadge, ownCap, ownEmblem, ownInset, ownSurface, ownTab } from './ownstyles.js';
import { box, contrast, gradient, icon, leaf, rgb } from './shapes.js';

export interface Style {
  /** In English and Traditional Chinese. */
  names: [string, string];
  moods: [string, string];
  suits: string;
  background: string; surface: string; text: string; muted: string;
  primary: string; onPrimary: string; soft: string; onSoft: string;
  /** Text on the hero picture. */
  onHero: string;
  /** Colours for badges and decoration. */
  accents: readonly string[];
  /** Corner radius of cards. */
  radius: number;
  /** FontTypeface of headings: 0 default, 2 serif, 3 monospace. */
  headingFont: '0' | '2' | '3';
  headingSize: number;
  dark?: boolean;
  rules: string;
}

/** Text colours are readable on the colours they are used with; a test checks this. */
export const STYLES = {
  swiss: {
    names: ['Swiss', '瑞士極簡'], moods: ['Precise, confident, big type', '俐落自信，大字排版'],
    suits: 'tools, news, portfolios, timetables, finance',
    background: '#FFFFFF', surface: '#FFFFFF', text: '#111111', muted: '#5C5C5C', primary: '#D8001D', onPrimary: '#FFFFFF', soft: '#F0F0F0', onSoft: '#111111', onHero: '#FFFFFF',
    accents: ['#111111', '#D8001D', '#111111'], radius: 0, headingFont: '0', headingSize: 36,
    rules: 'Everything is aligned to one left edge. No boxes, no shadows, no rounded corners: thin black rules separate the rows. One red area per screen. Size contrast does the work, so headings are huge and details small.',
  },
  daylight: {
    names: ['Daylight', '晨光清新'], moods: ['Open, hopeful, easy to read', '開闊明亮，好讀好用'],
    suits: 'health, habits, education, weather, travel, everyday tools',
    background: '#F4F7F8', surface: '#FFFFFF', text: '#17262E', muted: '#52636C', primary: '#14597A', onPrimary: '#FFFFFF', soft: '#D9E8EE', onSoft: '#12475F', onHero: '#12303F',
    accents: ['#14597A', '#14597A', '#14597A'], radius: 18, headingFont: '0', headingSize: 28,
    rules: 'A painted sky with one subject at the top, everything below it quiet. Rows that belong together share one white card and are separated by hairlines; never one card per row. Icons are plain lines in the main colour, without coloured tiles.',
  },
  dusk: {
    names: ['Dusk', '暮色山景'], moods: ['Quiet, cinematic, for the evening', '靜謐電影感，適合夜晚'],
    suits: 'music, dating, events, games, meditation, stargazing',
    background: '#141B24', surface: '#1E2833', text: '#F6EFE6', muted: '#B4BCC4', primary: '#F0A868', onPrimary: '#2A1707', soft: '#2E3A47', onSoft: '#F3D9BF', onHero: '#FFFFFF',
    accents: ['#F0A868', '#F0A868', '#F0A868'], radius: 18, headingFont: '0', headingSize: 32, dark: true,
    rules: 'One landscape in evening light carries all the colour and fades into the dark ground. Everything else is slate grey with warm white text; the apricot is only for the main button, the current tab and icons. No glow, no violet, no glass.',
  },
  pop: {
    names: ['Pop', '普普撞色'], moods: ['Loud, funny, full of energy', '大膽有趣，活力十足'],
    suits: 'children, quizzes, food, school projects, young brands',
    background: '#FFE15A', surface: '#FFFFFF', text: '#141414', muted: '#4A4530', primary: '#FF6B9A', onPrimary: '#141414', soft: '#7ED6FF', onSoft: '#141414', onHero: '#141414',
    accents: ['#7ED6FF', '#FF6B9A', '#8CE99A'], radius: 12, headingFont: '0', headingSize: 32,
    rules: 'Thick black outlines and hard black shadows without blur. Flat strong colours next to each other, black text on all of them. Bold type. Wording may be playful.',
  },
  organic: {
    names: ['Organic', '自然手感'], moods: ['Calm, earthy, hand-made', '沉靜溫潤，大地色調'],
    suits: 'plants, food, wellness, travel, journals, small shops',
    background: '#DFE6D2', surface: '#F3F5E9', text: '#233020', muted: '#4D5A46', primary: '#3C5A33', onPrimary: '#FFFFFF', soft: '#C6D4AE', onSoft: '#2A4323', onHero: '#FFFFFF',
    accents: ['#A4532C', '#3C5A33', '#8A6A1F'], radius: 24, headingFont: '2', headingSize: 30,
    rules: 'Landscape shapes and leaf-like cards with two big and two small corners. Serif headings. No pure white areas, no pure black, no bright colours. Generous space, slow and friendly wording.',
  },
  deco: {
    names: ['Deco', '裝飾藝術'], moods: ['Elegant, precious, evening', '典雅奢華，夜色金線'],
    suits: 'restaurants, hotels, jewellery, weddings, culture, premium services',
    background: '#0D211B', surface: '#15302A', text: '#F5EEDF', muted: '#B9C2B3', primary: '#DDBE7F', onPrimary: '#1D1707', soft: '#21463C', onSoft: '#F1DCAD', onHero: '#F5EEDF',
    accents: ['#DDBE7F', '#DDBE7F', '#DDBE7F'], radius: 2, headingFont: '2', headingSize: 30, dark: true,
    rules: 'Deep green with thin gold lines, symmetrical and centred. Gold is for lines, icons and the one main button, never for large areas. Serif headings, few words, wide spacing.',
  },
} as const satisfies Record<string, Style>;

export type StyleName = keyof typeof STYLES;
export const styleNames = Object.keys(STYLES) as [StyleName, ...StyleName[]];
export const isStyleName = (name: string): name is StyleName => Object.hasOwn(STYLES, name);

/** A built-in style by its name, or one that was designed for the user. */
export type Look = StyleName | OwnStyle;
export const lookName = (look: Look): string => (typeof look === 'string' ? look : look.name);
export function getStyle(look: Look): Style {
  if (typeof look === 'string') return STYLES[look];
  const { line: _, ...colours } = look.colours;
  return {
    names: [look.title, look.title], moods: [look.mood, look.mood], suits: look.mood, ...colours, accents: look.accents,
    radius: look.radius, headingFont: ({ sans: '0', serif: '2', mono: '3' } as const)[look.headingFont], headingSize: look.headingSize, dark: isDark(look), rules: look.rules,
  };
}

export const ART_KINDS = ['hero', 'symbol', 'card', 'button', 'button-soft', 'field', 'badge', 'tab', 'tab-active', 'icon', 'svg'] as const;
export interface Art {
  kind: (typeof ART_KINDS)[number];
  width: number;
  height: number;
  icon?: string;
  /** One slice of a card or field. The ends keep their shape, only the middle is stretched. */
  part?: 'left' | 'middle' | 'right';
  /** Which of the accents a badge uses. */
  tone?: number;
  /** Colour of an icon. */
  color?: string;
  /** Own drawing, for the kind svg. */
  svg?: string;
}

/** Space that the drawing leaves free around a card, button or field, for its shadow. Content starts after it. */
export const artInset = (look: Look): number => (typeof look !== 'string' ? ownInset(look) : { swiss: 0, daylight: 0, dusk: 0, pop: 5, organic: 0, deco: 1 }[look]);

/** Width of the left and right slice of a card or field; 0 if the style needs no slices. */
export const artCap = (look: Look): number => (typeof look !== 'string' ? ownCap(look) : { swiss: 0, daylight: 18, dusk: 18, pop: 20, organic: 24, deco: 18 }[look]);

/** Scenery behind the heading. It may be stretched to the width of the screen, so it contains nothing round. */
const heroes: Record<StyleName, (w: number, h: number) => string> = {
  swiss: (w, h) => `<rect width="${w}" height="${h}" fill="#D8001D"/>`,
  daylight: (w, h) => `<defs>${gradient('g', '#9CCBE0', '#FBE9D2', 'x1="0" y1="0" x2="0" y2="1"')}${gradient('fade', '#8FB59A', '#F4F7F8', 'x1="0" y1="0" x2="0" y2="1"')}</defs><rect width="${w}" height="${h}" fill="url(#g)"/>
    <path d="M0 ${h * 0.84}L${w * 0.2} ${h * 0.74}L${w * 0.42} ${h * 0.82}L${w * 0.66} ${h * 0.68}L${w} ${h * 0.82}V${h + 2}H0Z" fill="#A9C8CF"/><path d="M0 ${h * 0.9}Q${w * 0.3} ${h * 0.78} ${w * 0.58} ${h * 0.87}T${w} ${h * 0.84}V${h + 2}H0Z" fill="url(#fade)"/>`,
  dusk: (w, h) => `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1B2C40"/><stop offset=".45" stop-color="#4A5568"/><stop offset=".72" stop-color="#C98259"/><stop offset=".85" stop-color="#F0B27A"/></linearGradient>${gradient('near', '#1D2732', '#141B24', 'x1="0" y1="0" x2="0" y2="1"')}</defs><rect width="${w}" height="${h * 0.95}" fill="url(#g)"/>
    <g fill="#FFFFFF">${[[0.08, 0.1, 1], [0.2, 0.2, 0.7], [0.36, 0.08, 1], [0.52, 0.18, 0.8], [0.63, 0.07, 0.7], [0.94, 0.12, 1]].map(([x, y, r]) => `<circle cx="${x! * w}" cy="${y! * h}" r="${r}" opacity=".8"/>`).join('')}</g>
    <path d="M0 ${h * 0.7}L${w * 0.14} ${h * 0.6}L${w * 0.26} ${h * 0.67}L${w * 0.45} ${h * 0.5}L${w * 0.6} ${h * 0.64}L${w * 0.78} ${h * 0.52}L${w} ${h * 0.68}V${h}H0Z" fill="#6B5560"/>
    <path d="M0 ${h * 0.76}L${w * 0.2} ${h * 0.66}L${w * 0.38} ${h * 0.78}L${w * 0.62} ${h * 0.66}L${w * 0.82} ${h * 0.77}L${w} ${h * 0.7}V${h}H0Z" fill="#3A3D4C"/>
    <path d="M0 ${h * 0.74}Q${w * 0.22} ${h * 0.72} ${w * 0.48} ${h * 0.83}T${w} ${h * 0.8}V${h}H0Z" fill="url(#near)"/><rect y="${h - 2}" width="${w}" height="2" fill="#141B24"/>`,
  pop: (w, h) => `<rect width="${w}" height="${h}" fill="#7ED6FF"/><rect y="${h - 4}" width="${w}" height="4" fill="#141414"/>`,
  organic: (w, h) => `<defs>${gradient('g', '#52733F', '#36522E', 'x1="0" y1="0" x2="0" y2="1"')}</defs><path d="M0 0H${w}V${h * 0.86}Q${w * 0.72} ${h * 1.08} ${w * 0.42} ${h * 0.92}T0 ${h * 0.95}Z" fill="url(#g)"/>
    <path d="M${w * 0.45} ${h * 0.96}Q${w * 0.7} ${h * 0.42} ${w} ${h * 0.6}V${h * 0.86}Q${w * 0.72} ${h * 1.08} ${w * 0.45} ${h * 0.96}Z" fill="#6E8C52" opacity=".75"/>
    <path d="M${w * 0.66} ${h * 0.99}Q${w * 0.84} ${h * 0.6} ${w} ${h * 0.74}V${h * 0.86}Q${w * 0.84} ${h} ${w * 0.66} ${h * 0.99}Z" fill="#A9BE82" opacity=".8"/>`,
  deco: (w, h) => {
    const rays = Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (i / 12); return `M${w / 2} ${h}L${w / 2 - Math.cos(a) * w * 0.62} ${h - Math.sin(a) * h * 0.97}`; }).join('');
    return `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#DDBE7F" stop-opacity=".12"/><stop offset="1" stop-color="#DDBE7F" stop-opacity=".6"/></linearGradient></defs><rect width="${w}" height="${h}" fill="#0D211B"/>
      <path d="${rays}" stroke="url(#g)" stroke-width="1" fill="none" opacity=".55"/><ellipse cx="${w / 2}" cy="${h}" rx="${w * 0.4}" ry="${h * 0.86}" fill="#0D211B"/>${[0.4, 0.375].map((r) => `<ellipse cx="${w / 2}" cy="${h}" rx="${w * r}" ry="${h * r * 2.15}" fill="none" stroke="#DDBE7F" stroke-width="1" opacity=".8"/>`).join('')}
      <path d="M0 ${h - 1}H${w}" stroke="#DDBE7F" stroke-width="1.5"/>`;
  },
};

/** The subject of the hero with the app's own symbol in it. Keeps its size on every screen, at the right edge of the hero. */
function subject(name: Look, w: number, h: number, symbol: string): string {
  if (typeof name !== 'string') return ownEmblem(name, w, h, symbol);
  const at = (x: number, y: number, size: number, c: string, stroke?: number) => icon(symbol, x - size / 2, y - size / 2, size, c, stroke);
  const cloud = (x: number, y: number) => `<path d="M${x} ${y}h62a10 10 0 0 0-8-16 16 16 0 0 0-29-4 13 13 0 0 0-19 8 8 8 0 0 0-6 12Z" fill="#FFFFFF" opacity=".88"/>`;
  switch (name) {
    case 'swiss': {
      const r = w * 0.86;
      return `<circle cx="${r}" cy="${h * 0.3}" r="${r}" fill="#B00018"/><path d="M0 ${h * 0.3}A${r} ${r} 0 0 1 ${r * 2} ${h * 0.3}Z" fill="#111111"/>${at(w * 0.6, h * 0.49, 72, '#FFFFFF', 1.75)}`;
    }
    case 'daylight': return `${cloud(2, h * 0.17)}<circle cx="${w * 0.48}" cy="${h * 0.4}" r="40" fill="#FFF7E6"/>${at(w * 0.48, h * 0.4, 42, '#C26A2C')}${cloud(w * 0.62, h * 0.63)}`;
    case 'dusk': return `<circle cx="${w * 0.48}" cy="${h * 0.3}" r="38" fill="#FBE6CC"/>${at(w * 0.48, h * 0.3, 40, '#8A4B25')}`;
    case 'pop': {
      const y = h * 0.4;
      return `<circle cx="${w * 0.52 + 6}" cy="${y + 6}" r="50" fill="#141414"/><circle cx="${w * 0.52}" cy="${y}" r="50" fill="#FF6B9A" stroke="#141414" stroke-width="3"/>${at(w * 0.52, y, 54, '#141414', 2.25)}
        <path d="M6 ${h * 0.87}l20-34 20 34Z" fill="#FFE15A" stroke="#141414" stroke-width="3" stroke-linejoin="round"/><path d="M58 ${h * 0.84}q8-14 16 0t16 0 16 0 16 0" fill="none" stroke="#141414" stroke-width="4" stroke-linecap="round"/>`;
    }
    case 'organic': return `<circle cx="${w * 0.48}" cy="${h * 0.34}" r="40" fill="#D9A05B"/>${at(w * 0.48, h * 0.34, 42, '#3A2A12')}`;
    case 'deco': return icon(symbol, (w - Math.min(w, h)) / 2, (h - Math.min(w, h)) / 2, Math.min(w, h), '#DDBE7F', 1.25);
  }
}

function surface(name: Look, kind: 'card' | 'button' | 'button-soft' | 'field', w: number, h: number): string {
  if (typeof name !== 'string') return ownSurface(name, kind, w, h);
  const s = getStyle(name);
  const main = kind === 'button';
  const fill = main ? s.primary : kind === 'button-soft' ? s.soft : s.surface;
  const pill = kind === 'button' || kind === 'button-soft';
  switch (name) {
    case 'swiss':
      if (kind === 'card') return `<rect width="${w}" height="2" fill="#111111"/>`;
      if (kind === 'field') return `<rect y="${h - 2}" width="${w}" height="2" fill="#111111"/>`;
      return main ? `<rect width="${w}" height="${h}" fill="${fill}"/>` : box(1, 1, w - 2, h - 2, 0, 'fill="#FFFFFF" stroke="#111111" stroke-width="2"');
    case 'daylight': case 'dusk':
      if (kind === 'field') return box(0.75, 0.75, w - 1.5, h - 1.5, 12, `fill="${fill}" stroke="${name === 'dusk' ? '#4A5866' : '#B7C7CE'}" stroke-width="1.5"`);
      return box(0, 0, w, h, pill ? 14 : s.radius, `fill="${fill}"`);
    case 'pop':
      return `${box(6, 6, w - 6, h - 6, s.radius, 'fill="#141414"')}${box(1.5, 1.5, w - 8, h - 8, s.radius, `fill="${fill}" stroke="#141414" stroke-width="3"`)}`;
    case 'organic':
      if (kind === 'field') return box(1, 1, w - 2, h - 2, 16, `fill="${s.surface}" stroke="#8C9C79" stroke-width="1.5"`);
      return pill ? box(0, 0, w, h, 99, `fill="${fill}"`) : `<path d="${leaf(w, h, s.radius, 10)}" fill="${fill}"/>`;
    case 'deco': {
      if (main) return `<defs>${gradient('g', '#EBD29B', '#CDA962')}</defs>${box(0, 0, w, h, 2, 'fill="url(#g)"')}${box(4.5, 4.5, w - 9, h - 9, 0, 'fill="none" stroke="#1D1707" stroke-opacity=".45"')}`;
      const line = `stroke="#DDBE7F" stroke-opacity="${kind === 'button-soft' ? 0.9 : 0.5}"`;
      const c = 9; // Corners cut inwards, as on old picture frames.
      return `<path d="M${c} .5H${w - c}A${c} ${c} 0 0 0 ${w - 0.5} ${c}V${h - c}A${c} ${c} 0 0 0 ${w - c} ${h - 0.5}H${c}A${c} ${c} 0 0 0 .5 ${h - c}V${c}A${c} ${c} 0 0 0 ${c} .5Z" fill="${kind === 'button-soft' ? 'none' : s.surface}" ${line}/>`;
    }
  }
}

function badge(name: Look, w: number, symbol: string, tone: number): string {
  if (typeof name !== 'string') return ownBadge(name, w, symbol, tone);
  const s = getStyle(name);
  const colour = s.accents[tone % 3]!;
  const glyph = (c: string, share = 0.52, stroke = 2) => icon(symbol, (w * (1 - share)) / 2, (w * (1 - share)) / 2, w * share, c, stroke);
  switch (name) {
    case 'swiss': return glyph(colour, 0.72, 2.25);
    case 'daylight': case 'dusk': return glyph(colour, 0.6, 1.75);
    case 'pop': return `${box(1.5, 1.5, w - 3, w - 3, w * 0.22, `fill="${colour}" stroke="#141414" stroke-width="3"`)}${glyph('#141414', 0.54, 2.5)}`;
    case 'organic': return `<path d="${leaf(w, w, w * 0.5, w * 0.2)}" fill="${colour}"/>${glyph('#FFFFFF', 0.5)}`;
    case 'deco': return `<path d="M${w / 2} 1L${w - 1} ${w / 2}L${w / 2} ${w - 1}L1 ${w / 2}Z" fill="none" stroke="#DDBE7F"/>${glyph(colour, 0.42, 1.75)}`;
  }
}

function tab(name: Look, w: number, h: number, symbol: string, active: boolean): string {
  if (typeof name !== 'string') return ownTab(name, w, h, symbol, active);
  const s = getStyle(name);
  const size = 24;
  const at = (c: string) => icon(symbol, (w - size) / 2, (h - size) / 2, size, c);
  if (!active) return at(s.muted);
  if (name === 'swiss') return `<rect x="${w / 2 - 12}" width="24" height="3" fill="${s.primary}"/>${at(s.primary)}`;
  if (name === 'deco') return `<path d="M${w / 2 - 14} .75H${w / 2 + 14}" stroke="${s.primary}" stroke-width="1.5"/>${at(s.primary)}`;
  const pill = Math.min(w, 56);
  return `${box((w - pill) / 2 + 1.5, 1.5, pill - 3, h - 3, 99, `fill="${name === 'pop' ? s.primary : s.soft}"${name === 'pop' ? ' stroke="#141414" stroke-width="2.5"' : ''}`)}${at(s.onSoft)}`;
}

/** The drawing as a complete SVG document, in the units App Inventor uses for Width and Height. */
export function drawArt(name: Look, a: Art): string {
  const { width: w, height: h } = a;
  const s = getStyle(name);
  const symbol = () => { if (!a.icon) throw new Error(`Give an icon for the kind ${a.kind}.`); return a.icon; };
  let body: string;
  let left = 0;
  let span = w;
  let tall = h;
  switch (a.kind) {
    case 'svg': {
      if (!a.svg || !/^\s*<svg[\s>][\s\S]*<\/svg>\s*$/.test(a.svg)) throw new Error('Give a complete <svg> element for the kind svg.');
      return a.svg;
    }
    case 'hero':
      if (typeof name === 'string') body = heroes[name](w, h);
      else { body = name.hero; span = HERO_WIDTH; tall = name.heroHeight; }
      break;
    case 'symbol': body = subject(name, w, h, symbol()); break;
    case 'badge': body = badge(name, Math.min(w, h), symbol(), a.tone ?? 0); break;
    case 'tab': case 'tab-active': body = tab(name, w, h, symbol(), a.kind === 'tab-active'); break;
    case 'icon': body = icon(symbol(), 0, 0, Math.min(w, h), a.color ?? s.text); break;
    default: {
      const cap = artCap(name);
      if (!a.part || !cap) { body = surface(name, a.kind, w, h); break; }
      // A slice shows a section of a drawing that is wide enough for both ends.
      const whole = cap * 2 + 40;
      left = { left: 0, middle: cap, right: whole - cap }[a.part];
      span = a.part === 'middle' ? 40 : cap;
      body = surface(name, a.kind, whole, h);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${left} 0 ${span} ${tall}" preserveAspectRatio="none">${body}</svg>`;
}

// --- a complete example screen, used for the previews and as a pattern for the assistant

export interface Sample {
  /** Icon that stands for the app; drawn into the hero. */
  symbol: string;
  heading: string;
  subtitle: string;
  items: { icon: string; title: string; detail: string }[];
  button: string;
  tabs: { icon: string; text: string }[];
}
export interface AddOperation { op: 'add'; type: string; name: string; parent?: string; properties: Record<string, string | number | boolean> }
export interface Example { assets: (Art & { name: string })[]; screen: Record<string, string | number | boolean>; components: AddOperation[] }

export const DEFAULT_SAMPLE: Sample = {
  symbol: 'footprints', heading: 'Thursday', subtitle: '1 of 3 habits done',
  items: [{ icon: 'footprints', title: 'Morning walk', detail: '20 minutes' }, { icon: 'book-open', title: 'Read a chapter', detail: 'Page 84' }, { icon: 'droplet', title: 'Drink water', detail: '3 of 8 glasses' }],
  button: 'Add a habit', tabs: [{ icon: 'house', text: 'Today' }, { icon: 'chart-bar', text: 'Progress' }, { icon: 'user', text: 'Me' }],
};

const CLEAR = '#FFFFFF00';
/** Phones are 360 to 412 units wide. Pictures drawn for a width in between are hardly distorted on any of them. */
const WIDTH = HERO_WIDTH;

/** How the example is arranged. */
function layoutOf(look: Look) {
  if (typeof look !== 'string') {
    const centred = look.align === 'centre';
    return {
      centred, grouped: look.rows !== 'cards', boxed: look.rows === 'together', heroHeight: look.heroHeight, heroFile: 'hero.png', headingAt: '2', belowText: 22,
      symbol: centred ? { width: 64, height: 64 } : { width: 128, height: look.heroHeight }, belowSymbol: 10,
      tabText: contrast(rgb(look.colours.primary), rgb(look.colours.surface)) >= 4.5 ? look.colours.primary : look.colours.text,
    };
  }
  const centred = look === 'deco';
  const heroHeight = look === 'swiss' || look === 'dusk' ? 248 : 204;
  const s = getStyle(look);
  return {
    centred, grouped: look === 'daylight' || look === 'dusk' || look === 'swiss', boxed: look === 'daylight' || look === 'dusk', heroHeight, heroFile: `hero.${look === 'organic' ? 'png' : 'jpg'}`,
    headingAt: look === 'swiss' ? '3' : '2', belowText: look === 'dusk' ? 84 : 22,
    symbol: { width: centred ? 44 : look === 'swiss' ? 140 : 128, height: centred ? 44 : heroHeight }, belowSymbol: 18,
    tabText: s.dark || look === 'pop' ? s.text : s.primary,
  };
}

export function exampleScreen(name: Look, sample: Sample): Example {
  const s = getStyle(name);
  const assets: Example['assets'] = [];
  const components: AddOperation[] = [];
  const picture = (file: string, art: Art) => { assets.push({ name: file, ...art }); return file; };
  let spacers = 0;
  const add = (type: string, id: string, parent: string | undefined, properties: AddOperation['properties']) => { components.push({ op: 'add', type, name: id, ...parent && { parent }, properties }); return id; };
  const gap = (parent: string | undefined, size: { Width?: number | string; Height?: number | string }) => add('Label', `Space${++spacers}`, parent, { Text: '', HasMargins: false, ...size });
  const text = (id: string, parent: string, value: string, size: number, colour: string, more: AddOperation['properties'] = {}) =>
    add('Label', id, parent, { Text: value, FontSize: size, TextColor: colour, HasMargins: false, ...more });

  const { centred, grouped, boxed, heroHeight, symbol, ...layout } = layoutOf(name);
  const inset = artInset(name);
  const side = 20 - inset;
  const screen = {
    TitleVisible: false, ShowStatusBar: true, Scrollable: false, ScreenOrientation: 'portrait', BackgroundColor: s.background, PrimaryColor: s.primary, PrimaryColorDark: s.dark ? s.background : s.text, AccentColor: s.primary,
  };

  const heading = { FontBold: true, FontTypeface: s.headingFont, Width: 'fill', TextAlignment: centred ? '1' : '0' };
  const hero = add(centred ? 'VerticalArrangement' : 'HorizontalArrangement', 'Hero', undefined, { Width: 'fill', Height: heroHeight, BackgroundColor: CLEAR, AlignVertical: centred ? '3' : '1', ...centred && { AlignHorizontal: '3' }, Image: picture(layout.heroFile, { kind: 'hero', width: WIDTH, height: heroHeight }) });
  const subjectImage = () => add('Image', 'HeroSymbol', hero, { Picture: picture('symbol.png', { kind: 'symbol', icon: sample.symbol, ...symbol }), Width: symbol.width, Height: symbol.height });
  if (centred) { subjectImage(); gap(hero, { Height: layout.belowSymbol }); } else gap(hero, { Width: 20 });
  const heroText = add('VerticalArrangement', 'HeroText', hero, { Width: 'fill', ...!centred && { Height: 'fill' }, BackgroundColor: CLEAR, AlignVertical: layout.headingAt });
  text('Heading', heroText, sample.heading, s.headingSize, s.onHero, heading);
  gap(heroText, { Height: 6 });
  text('Subtitle', heroText, sample.subtitle, 16, s.onHero, { Width: 'fill', TextAlignment: heading.TextAlignment });
  gap(heroText, { Height: layout.belowText });
  if (!centred) subjectImage();

  const row = add('HorizontalArrangement', 'Page', undefined, { Width: 'fill', Height: 'fill', BackgroundColor: CLEAR });
  gap(row, { Width: side });
  const content = add('VerticalArrangement', 'Content', row, { Width: 'fill', Height: 'fill', BackgroundColor: CLEAR });
  gap(row, { Width: side });
  gap(content, { Height: 16 });
  const rowHeight = 72 + inset * 2;
  // Rows that belong together share one card, where the style wants it.
  const cardHeight = boxed ? rowHeight * sample.items.length : rowHeight;
  const cap = artCap(name);
  /** A card made of three slices; returns the middle one, which takes the content. */
  const sliced = (type: 'HorizontalArrangement' | 'VerticalArrangement', id: string, height: number) => {
    const slice = (part: 'left' | 'middle' | 'right') => picture(`card-${part}.png`, { kind: 'card', part, width: part === 'middle' ? 40 : cap, height });
    const whole = add('HorizontalArrangement', id, content, { Width: 'fill', Height: height, BackgroundColor: CLEAR });
    add('Image', `${id}Left`, whole, { Picture: slice('left'), Width: cap, Height: height });
    const middle = add(type, `${id}Middle`, whole, { Width: 'fill', Height: height, Image: slice('middle'), BackgroundColor: CLEAR, AlignVertical: '2' });
    add('Image', `${id}Right`, whole, { Picture: slice('right'), Width: cap, Height: height });
    return middle;
  };
  const list = boxed ? sliced('VerticalArrangement', 'List', cardHeight) : undefined;
  const chevron = picture('chevron.png', { kind: 'icon', icon: 'chevron-right', width: 20, height: 20, color: s.muted });
  sample.items.forEach((item, i) => {
    const n = i + 1;
    const c = !grouped ? sliced('HorizontalArrangement', `Row${n}`, rowHeight)
      : add('HorizontalArrangement', `Row${n}`, list ?? content, { Width: 'fill', Height: boxed && i ? rowHeight - 1 : rowHeight, ...!boxed && { Image: picture('card.png', { kind: 'card', width: WIDTH - side * 2, height: rowHeight }) }, BackgroundColor: CLEAR, AlignVertical: '2' });
    add('Image', `Badge${n}`, c, { Picture: picture(`badge-${item.icon}.png`, { kind: 'badge', icon: item.icon, tone: i, width: 44, height: 44 }), Width: 44, Height: 44 });
    gap(c, { Width: 14 });
    const lines = add('VerticalArrangement', `Lines${n}`, c, { Width: 'fill', BackgroundColor: CLEAR });
    text(`Title${n}`, lines, item.title, 16, s.text, { FontBold: true });
    gap(lines, { Height: 2 });
    text(`Detail${n}`, lines, item.detail, 13, s.muted);
    add('Image', `More${n}`, c, { Picture: chevron, Width: 20, Height: 20 });
    if (i === sample.items.length - 1) return;
    if (list) add('Label', `Line${n}`, list, { Text: '', HasMargins: false, Width: 'fill', Height: 1, BackgroundColor: s.soft });
    else if (!grouped) gap(content, { Height: 10 });
  });
  gap(content, { Height: 'fill' });
  const buttonHeight = 52 + inset * 2;
  add('Button', 'MainButton', content, { Text: sample.button, Width: 'fill', Height: buttonHeight, Image: picture('button.png', { kind: 'button', width: WIDTH - side * 2, height: buttonHeight }), TextColor: s.onPrimary, FontSize: 16, FontBold: true });
  gap(content, { Height: 14 });

  const bar = add('HorizontalArrangement', 'Tabs', undefined, { Width: 'fill', Height: 68, BackgroundColor: s.surface, AlignVertical: '2' });
  sample.tabs.forEach((t, i) => {
    const n = i + 1;
    const one = add('VerticalArrangement', `Tab${n}`, bar, { Width: 'fill', BackgroundColor: CLEAR, AlignHorizontal: '3' });
    add('Image', `TabIcon${n}`, one, { Picture: picture(`tab-${t.icon}${i ? '' : '-active'}.png`, { kind: i ? 'tab' : 'tab-active', icon: t.icon, width: 72, height: 34 }), Width: 72, Height: 34, Clickable: true });
    text(`TabText${n}`, one, t.text, 13, i ? s.muted : layout.tabText, { Width: 'fill', TextAlignment: '1', FontBold: !i });
  });
  const seen = new Set<string>();
  return { assets: assets.filter((a) => !seen.has(a.name) && seen.add(a.name)), screen, components };
}

const escape = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const css = (v: unknown) => (typeof v === 'number' ? `${v}px` : undefined);

/** Shows an example the way App Inventor lays it out. Only covers what exampleScreen uses. */
export function exampleHtml(name: Look, sample: Sample): string {
  const { assets, screen, components } = exampleScreen(name, sample);
  const url = new Map(assets.map((a) => [a.name, `data:image/svg+xml;base64,${Buffer.from(drawArt(name, a)).toString('base64')}`]));
  const picture = (file: unknown) => (file ? `background:url(${url.get(String(file))}) 0 0/100% 100%;` : '');
  const draw = (parent: string | undefined, vertical: boolean): string => components.filter((c) => c.parent === parent).map((c) => {
    const p = c.properties;
    const along = vertical ? p.Height : p.Width;
    const across = vertical ? p.Width : p.Height;
    const size = `flex:${along === 'fill' ? '1 1 0' : '0 0 auto'};${vertical ? 'height' : 'width'}:${css(along) ?? 'auto'};${vertical ? 'width' : 'height'}:${across === 'fill' ? '100%' : css(across) ?? 'auto'};min-width:0;box-sizing:border-box;`;
    const colour = p.BackgroundColor && p.BackgroundColor !== CLEAR ? `background:${p.BackgroundColor};` : '';
    const font = `font-size:${p.FontSize ?? 14}px;font-weight:${p.FontBold ? 700 : 400};color:${p.TextColor ?? '#000'};text-align:${p.TextAlignment === '1' ? 'center' : 'left'};${p.FontTypeface === '2' ? 'font-family:Georgia,"Noto Serif TC","Noto Serif SC",serif;' : p.FontTypeface === '3' ? 'font-family:"Roboto Mono",Consolas,Menlo,"Noto Sans TC","Microsoft JhengHei",monospace;' : ''}`;
    if (c.type === 'Label') return `<div style="${size}${font}${colour}line-height:1.25">${escape(String(p.Text))}</div>`;
    if (c.type === 'Image') return `<div style="${size}${picture(p.Picture)}"></div>`;
    if (c.type === 'Button') return `<div style="${size}${picture(p.Image)}${font}display:flex;align-items:center;justify-content:center">${escape(String(p.Text))}</div>`;
    const v = c.type === 'VerticalArrangement';
    const place = (value: unknown) => (value === '2' ? 'center' : value === '3' ? 'flex-end' : 'flex-start');
    const alignH = p.AlignHorizontal === '3' ? 'center' : 'flex-start';
    return `<div style="${size}${colour}${picture(p.Image)}display:flex;flex-direction:${v ? 'column' : 'row'};${v ? `justify-content:${place(p.AlignVertical)};align-items:${alignH}` : `align-items:${place(p.AlignVertical)}`}">${draw(c.name, v)}</div>`;
  }).join('');
  return `<div style="width:360px;height:700px;overflow:hidden;display:flex;flex-direction:column;background-color:${screen.BackgroundColor};font-family:Roboto,'Noto Sans TC','Microsoft JhengHei','PingFang TC',sans-serif">${draw(undefined, true)}</div>`;
}
