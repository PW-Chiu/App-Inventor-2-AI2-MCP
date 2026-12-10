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
import { Studio } from '../src/studio.js';
import { DEFAULT_SAMPLE, exampleScreen, styleNames } from '../src/styles.js';

const chrome = process.env.CHROME_PATH ?? await findChrome().catch(() => undefined);
let dir: string;
let client: Client;
beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-'));
  const server = createServer(new AppInventorBrowser({ dataDir: dir }), undefined, undefined, new Studio(dir, { chromePath: chrome, headless: true }));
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
