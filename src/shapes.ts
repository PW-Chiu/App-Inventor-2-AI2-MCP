// Icons, outlines and colour arithmetic that all styles are drawn with.
import iconData from './data/icons.json' with { type: 'json' };

const ICONS: Record<string, string> = iconData;
export const iconNames = (): string[] => Object.keys(ICONS);

export const icon = (name: string, x: number, y: number, size: number, colour: string, stroke = 2) => {
  const body = ICONS[name];
  if (!body) throw new Error(`There is no icon "${name}". Available: ${iconNames().join(', ')}.`);
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${colour}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
};
export const gradient = (id: string, from: string, to: string, direction = 'x1="0" y1="0" x2="1" y2="1"') => `<linearGradient id="${id}" ${direction}><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;
export const box = (x: number, y: number, w: number, h: number, r: number, rest: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.max(0, Math.min(r, w / 2, h / 2))}" ${rest}/>`;
/** A rectangle whose top left and bottom right corners are much rounder. */
export const leaf = (w: number, h: number, big: number, small: number) => {
  const a = Math.min(big, h / 2);
  const b = Math.min(small, h / 2);
  return `M${a} 0H${w - b}Q${w} 0 ${w} ${b}V${h - a}Q${w} ${h} ${w - a} ${h}H${b}Q0 ${h} 0 ${h - b}V${a}Q0 0 ${a} 0Z`;
};

export type Rgb = [number, number, number];
export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

export const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Contrast ratio as defined by WCAG, from 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}
