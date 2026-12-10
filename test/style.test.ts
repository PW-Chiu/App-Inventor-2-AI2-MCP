import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { Component } from '../src/design.js';
import { addComponent, setProperties } from '../src/design.js';
import { Project } from '../src/project.js';
import { ownStyleProblems, ownStyleSchema } from '../src/ownstyles.js';
import { contrast, rgb } from '../src/shapes.js';
import { designGuide, designHints } from '../src/style.js';
import { DEFAULT_SAMPLE, STYLES, drawArt, exampleScreen, getStyle, lookName, styleNames } from '../src/styles.js';
import { parseXml } from '../src/xml.js';

const own = ownStyleSchema.array().parse(JSON.parse(readFileSync(new URL('./fixtures/own-styles.json', import.meta.url), 'utf8')));
const make = ($Type: string, $Name: string, properties: Record<string, string> = {}, $Components?: Component[]): Component => ({ $Type, $Name, $Version: '1', ...properties, ...($Components && { $Components }) });

it('offers styles whose texts are readable', () => {
  expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21);
  for (const name of styleNames) {
    const s = STYLES[name];
    const pairs = [['onPrimary', 'primary'], ['onSoft', 'soft'], ['text', 'background'], ['text', 'surface'], ['muted', 'background'], ['muted', 'surface']] as const;
    for (const [a, b] of pairs) expect(contrast(rgb(s[a]), rgb(s[b])), `${name}: ${a} on ${b}`).toBeGreaterThanOrEqual(4.5);
  }
});

it.each([...styleNames, ...own].map((look) => [lookName(look), look] as const))('has an example screen in the style %s that works in App Inventor', (_, name) => {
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
  expect(designGuide(name)).toContain(getStyle(name).primary);
});

it('finds mistakes in own styles', () => {
  const [good] = own as [typeof own[number]];
  expect(own.flatMap(ownStyleProblems)).toEqual([]);
  const problems = (change: object) => ownStyleProblems(ownStyleSchema.parse({ ...good, ...change })).join('\n');
  expect(problems({ colours: { ...good.colours, muted: good.colours.surface } })).toMatch(/muted on surface: contrast 1\.0, needs 4\.5/);
  expect(problems({ accents: ['#38281D', '#D9A35F', '#D9A35F'] })).toMatch(/accent 1 on surface/);
  expect(problems({ hero: '<rect>' })).toMatch(/hero: Invalid XML/);
  expect(problems({ hero: '</svg><svg>' })).toMatch(/hero: /);
  expect(problems({ hero: '<script>1</script>' })).toMatch(/hero: do not use/);
  expect(problems({ align: 'centre', heroHeight: 160 })).toMatch(/too low.*at least 172/);
  expect(() => ownStyleSchema.parse({ ...good, colours: { ...good.colours, line: 'red"/>' } })).toThrow(/RRGGBB/);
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
