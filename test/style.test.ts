import { expect, it } from 'vitest';
import type { Component } from '../src/design.js';
import { addComponent, setProperties } from '../src/design.js';
import { Project } from '../src/project.js';
import { contrast, designGuide, designHints } from '../src/style.js';
import { DEFAULT_SAMPLE, STYLES, drawArt, exampleScreen, styleNames } from '../src/styles.js';
import { parseXml } from '../src/xml.js';

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const make = ($Type: string, $Name: string, properties: Record<string, string> = {}, $Components?: Component[]): Component => ({ $Type, $Name, $Version: '1', ...properties, ...($Components && { $Components }) });

it('offers styles whose texts are readable', () => {
  expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21);
  for (const name of styleNames) {
    const s = STYLES[name];
    const pairs = [['onPrimary', 'primary'], ['onSoft', 'soft'], ['text', 'background'], ['text', 'surface'], ['muted', 'background'], ['muted', 'surface']] as const;
    for (const [a, b] of pairs) expect(contrast(rgb(s[a]), rgb(s[b])), `${name}: ${a} on ${b}`).toBeGreaterThanOrEqual(4.5);
  }
});

it.each(styleNames)('has an example screen in the style %s that works in App Inventor', (name) => {
  const { assets, screen, components } = exampleScreen(name, DEFAULT_SAMPLE);
  const project = Project.create('Demo');
  for (const a of assets) {
    expect(parseXml(drawArt(name, a)).tag).toBe('svg');
    project.setAsset(a.name, new Uint8Array([1]));
  }
  const design = project.design('Screen1');
  setProperties(design.Properties, screen, project.catalog);
  for (const c of components) addComponent(design, c, project.catalog);
  project.setDesign('Screen1', design);
  expect(project.validate()).toEqual([]);
  expect(designHints(design.Properties)).toEqual([]);
  expect(designGuide(name)).toContain(STYLES[name].primary);
});

it('draws an own picture and refuses unknown icons', () => {
  expect(() => drawArt('swiss', { kind: 'icon', width: 24, height: 24, icon: 'nothing' })).toThrow(/no icon "nothing".*heart/);
  expect(() => drawArt('swiss', { kind: 'svg', width: 24, height: 24, svg: '<p>' })).toThrow(/complete <svg>/);
});

it('points out what will look bad', () => {
  const hints = designHints(make('Form', 'Screen1', { BackgroundColor: '&HFFFFFFFF' }, [
    make('Label', 'Pale', { Text: 'x', TextColor: '&HFFCCCCCC' }),
    make('Button', 'Grey', { Text: 'x' }),
    make('Label', 'Party', { Text: '🎉 Done', TextColor: '&HFF000000' }),
    make('Button', 'Flat', { Text: 'x', BackgroundColor: '&HFF1D5FD1', TextColor: '&HFFFFFFFF', Height: '30' }),
    make('TextBox', 'Wide', { Width: '-2' }),
    make('AbsoluteArrangement', 'Stage', {}, [make('Image', 'Placed', { Left: '0', Top: '0' }), make('Image', 'Lost', { Left: '0' })]),
  ])).join('\n');
  expect(hints).toMatch(/Hard to read.*Pale \(1\.6:1\)\./);
  expect(hints).toMatch(/tap.*: Flat\./);
  expect(hints).toMatch(/grey look.*: Grey\./);
  expect(hints).toMatch(/Emoji.*: Party\./);
  expect(hints).toMatch(/edges.*: Wide\./);
  expect(hints).toMatch(/Left and Top.*: Lost\./);
});
