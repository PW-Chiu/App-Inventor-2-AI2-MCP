import { expect, it } from 'vitest';
import type { Component } from '../src/design.js';
import { contrast, designHints, PALETTES } from '../src/style.js';

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const make = ($Type: string, $Name: string, properties: Record<string, string> = {}, $Components?: Component[]): Component => ({ $Type, $Name, $Version: '1', ...properties, ...($Components && { $Components }) });

it('offers palettes whose texts are readable', () => {
  expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21);
  for (const [name, p] of Object.entries(PALETTES)) {
    const pairs = [['onPrimary', 'primary'], ['onSoft', 'soft'], ['primary', 'background'], ['primary', 'surface'], ['text', 'background'], ['text', 'surface'], ['muted', 'background'], ['muted', 'surface']] as const;
    for (const [a, b] of pairs) expect(contrast(rgb(p[a]), rgb(p[b])), `${name}: ${a} on ${b}`).toBeGreaterThanOrEqual(4.5);
  }
});

it('points out what will look bad', () => {
  const hints = designHints(make('Form', 'Screen1', { BackgroundColor: '&HFFFFFFFF' }, [
    make('Label', 'Pale', { Text: 'x', TextColor: '&HFFCCCCCC' }),
    make('Button', 'Grey', { Text: 'x' }),
    make('Button', 'Flat', { Text: 'x', BackgroundColor: '&HFF1D5FD1', TextColor: '&HFFFFFFFF', Height: '30' }),
    make('TextBox', 'Wide', { Width: '-2' }),
    make('AbsoluteArrangement', 'Stage', {}, [make('Image', 'Placed', { Left: '0', Top: '0' }), make('Image', 'Lost', { Left: '0' })]),
  ])).join('\n');
  expect(hints).toMatch(/Hard to read.*Pale \(1\.6:1\)\./);
  expect(hints).toMatch(/tap.*: Flat\./);
  expect(hints).toMatch(/grey look.*: Grey\./);
  expect(hints).toMatch(/edges.*: Wide\./);
  expect(hints).toMatch(/Left and Top.*: Lost\./);
});

it('has nothing to say about the page layout of the guide', () => {
  const p = (hex: string) => `&HFF${hex.slice(1)}`;
  const { ocean } = PALETTES;
  expect(designHints(make('Form', 'Screen1', { BackgroundColor: p(ocean.background) }, [
    make('HorizontalArrangement', 'Page', { Width: '-2' }, [
      make('Label', 'Left', { Width: '16' }),
      make('VerticalArrangement', 'Content', { Width: '-2' }, [
        make('Label', 'Heading', { Text: 'x', Width: '-2', FontSize: '28', FontBold: 'True', TextColor: p(ocean.text) }),
        make('TextBox', 'Name', { Width: '-2', Height: '48' }),
        make('Button', 'Save', { Text: 'x', Width: '-2', Height: '48', BackgroundColor: p(ocean.primary), TextColor: p(ocean.onPrimary) }),
      ]),
      make('Label', 'Right', { Width: '16' }),
    ]),
  ]))).toEqual([]);
});
