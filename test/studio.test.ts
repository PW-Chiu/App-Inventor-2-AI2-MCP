// Draws with a real, headless Chrome.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AppInventorBrowser, findChrome } from '../src/browser.js';
import { Project } from '../src/project.js';
import { createServer } from '../src/server.js';
import { type OwnStyle, OwnStyles } from '../src/ownstyles.js';
import { Studio } from '../src/studio.js';
import { DEFAULT_SAMPLE, exampleScreen, styleNames } from '../src/styles.js';

const chrome = process.env.CHROME_PATH ?? await findChrome().catch(() => undefined);
const own = JSON.parse(await fs.readFile(new URL('./fixtures/own-styles.json', import.meta.url), 'utf8')) as OwnStyle[];
let studio: Studio;
let dir: string;
let client: Client;
beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-'));
  studio = new Studio(dir, { chromePath: chrome, headless: true });
  const server = createServer(new AppInventorBrowser({ dataDir: dir }), undefined, undefined, studio);
  client = new Client({ name: 'test', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
});
afterAll(async () => { await client.close(); await fs.rm(dir, { recursive: true, force: true }); });
const call = async (name: string, args: Record<string, unknown>) => {
  const r = await client.callTool({ name, arguments: args });
  return { failed: !!r.isError, content: r.content as { type: string; text: string; mimeType?: string }[] };
};

it('picks a random style that differs from the last one', async () => {
  let last = '';
  for (let i = 0; i < 12; i++) {
    const text = (await call('choose_style', { sample: DEFAULT_SAMPLE, how: 'random' })).content[0]!.text;
    const style = /^Picked at random: (\w+)/.exec(text)![1]!;
    expect(styleNames).toContain(style);
    expect(style).not.toBe(last);
    last = style;
  }
});

it('names the available icons', async () => {
  const r = await call('choose_style', { sample: { ...DEFAULT_SAMPLE, symbol: 'nope' }, how: 'random' });
  expect(r.failed).toBe(true);
  expect(r.content[0]!.text).toMatch(/no icon "nope".*heart/);
});

it.skipIf(!chrome)('adds drawings to a project and asks before replacing them', async () => {
  const file = path.join(dir, 'Demo.aia');
  await call('create_project', { file });
  const { assets } = exampleScreen('pop', DEFAULT_SAMPLE);
  expect((await call('draw_assets', { file, style: 'pop', assets })).failed).toBe(false);
  const project = await Project.open(file);
  const card = Buffer.from(project.asset('card-left.png')!);
  expect(card.subarray(1, 4).toString()).toBe('PNG');
  const { width, height } = assets.find((a) => a.name === 'card-left.png')!;
  expect([card.readUInt32BE(16), card.readUInt32BE(20)]).toEqual([width * 3, height * 3]);
  expect([...project.asset('hero.jpg')!.slice(0, 2)]).toEqual([0xff, 0xd8]);
  expect((await call('draw_assets', { file, style: 'pop', assets: [assets[0]] })).content[0]!.text).toMatch(/already exist/);
}, 60_000);

it.skipIf(!chrome)('returns the previews as a picture', async () => {
  const r = await call('choose_style', { sample: { ...DEFAULT_SAMPLE, heading: '<b>&' }, how: 'picture', language: 'zh-TW' });
  expect(r.content[0]!.text).toContain('4 = pop (普普撞色)');
  expect(r.content[1]).toMatchObject({ type: 'image', mimeType: 'image/jpeg' });
}, 60_000);

it.skipIf(!chrome)('shows own styles, refuses unreadable ones and draws with the chosen one', async () => {
  const [a, b] = own as [OwnStyle, OwnStyle];
  const pale = { ...a, name: 'pale', hero: '<rect width="384" height="220" fill="#F6D79E"/>' };
  const refused = await call('choose_style', { sample: DEFAULT_SAMPLE, styles: [pale, b], how: 'picture' });
  expect(refused.failed).toBe(true);
  expect(refused.content[0]!.text).toMatch(/pale: onHero is hard to read on 100% of the hero/);
  expect(await studio.own.find('pale')).toBeUndefined();
  expect((await call('choose_style', { sample: DEFAULT_SAMPLE, styles: [{ ...a, name: 'pop' }], how: 'picture' })).content[0]!.text).toMatch(/"pop" is already used/);

  expect((await call('choose_style', { sample: DEFAULT_SAMPLE, styles: [a, b], how: 'picture', language: 'zh-TW' })).content[0]!.text).toContain(`2 = ${b.name} (${b.title})`);
  expect(await studio.own.chosen()).toEqual([]);
  expect((await call('design_guide', { style: b.name })).content[0]!.text).toContain(`## Style: ${b.name}`);
  expect((await studio.own.chosen()).map((s) => s.name)).toEqual([b.name]);
  expect((await call('design_guide', {})).content[0]!.text).toContain(`- ${b.name}: ${b.title}`);

  const file = path.join(dir, 'Own.aia');
  await call('create_project', { file });
  expect((await call('draw_assets', { file, style: b.name, assets: exampleScreen(b, DEFAULT_SAMPLE).assets })).failed).toBe(false);
  expect((await call('draw_assets', { file, style: 'nothing', assets: [{ name: 'a.png', kind: 'hero', width: 9, height: 9 }] })).content[0]!.text).toMatch(/no style "nothing".*swiss/);
}, 90_000);

it('keeps chosen styles and drops old suggestions', async () => {
  const folder = path.join(dir, 'store');
  const store = new OwnStyles(folder);
  const a = own[0]!;
  await store.suggest([a]);
  await store.choose(a.name);
  await expect(store.suggest([{ ...a, radius: 9 }])).rejects.toThrow(/another name/);
  for (let i = 0; i < 30; i++) await store.suggest([{ ...a, name: `draft-${i}` }]);
  const again = new OwnStyles(folder);
  expect(await again.find(a.name)).toEqual(a);
  expect(await again.find('draft-5')).toBeUndefined();
  expect(await again.find('draft-29')).toBeDefined();
});

it.skipIf(!chrome)('returns a click or a wish from the window', async () => {
  // The window belongs to the studio, so the test acts in it through the browser that it opens.
  const act = async (work: (page: import('playwright-core').Page) => Promise<void>) => {
    const inner = studio as unknown as { open(headless: boolean, args?: string[]): Promise<import('playwright-core').Browser> };
    const open = inner.open;
    inner.open = async (...args) => {
      const browser = await open.apply(studio, args);
      const newPage = browser.newPage.bind(browser);
      browser.newPage = async (o) => {
        const page = await newPage(o);
        const front = page.bringToFront.bind(page);
        page.bringToFront = async () => { await front(); await work(page); };
        return page;
      };
      return browser;
    };
    try { return await studio.choose([...styleNames, own[0]!], DEFAULT_SAMPLE, 'zh-TW', 30_000); } finally { inner.open = open; }
  };
  expect(await act((page) => page.click(`[data-style="${own[0]!.name}"]`, { noWaitAfter: true }))).toEqual({ style: own[0]!.name });
  expect(await act(async (page) => { await page.fill('#wish', ' 像老茶館 '); await page.press('#wish', 'Enter', { noWaitAfter: true }); })).toEqual({ wish: '像老茶館' });
}, 90_000);
