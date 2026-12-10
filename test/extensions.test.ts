import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ExtensionFinder } from '../src/extensions.js';
import { createServer } from '../src/server.js';

const C = 'https://community.appinventor.mit.edu';
const topic = (id: number, title: string, like_count = 0, tags: unknown[] = []) => ({ id, title, like_count, tags, last_posted_at: '2026-01-02T00:00:00Z' });
const original = unzipSync(await fs.readFile('test/fixtures/aix/BarOld.aix'));
const infos = 'com.example.Bar/files/component_build_infos.json';
const aix = zipSync({ ...original, [infos]: strToU8(JSON.stringify([{ type: 'com.example.Bar', permissions: ['android.permission.CAMERA'] }])) });

let dir: string, web: Record<string, () => Response>, asked: string[], client: Client;
const fake = (async (url: string | URL) => { asked.push(String(url)); return web[String(url)]?.() ?? new Response('', { status: 404 }); }) as typeof fetch;
const json = (x: unknown) => () => new Response(JSON.stringify(x));
const to = (location: string) => () => new Response(null, { status: 302, headers: { location } });
const call = async (name: string, args: Record<string, unknown>) => {
  const r: any = await client.callTool({ name, arguments: args });
  if (r.isError) throw new Error(r.content[0].text);
  return JSON.parse(r.content[0].text);
};

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ai2-ext-'));
  asked = [];
  web = {
    'https://mit-cml.github.io/extensions/': () => new Response('<tr><th>Name</th></tr><tr><td>\n BluetoothLE </td><td>Low &amp; slow</td><td>MIT</td><td>20240822</td><td><a href="data/ble.aix">x</a></td></tr>'),
    [`${C}/c/extensions/17.json?per_page=100&page=0`]: json({ topic_list: { more_topics_url: 'x', topics: [topic(1, '[PAID] Bluetooth Printer', 99), topic(2, 'How to use a bluetooth printer?', 50), topic(3, '[FREE] BluetoothPrinter', 5)] } }),
    [`${C}/c/extensions/17.json?per_page=100&page=1`]: json({ topic_list: { topics: [topic(4, 'Thermal', 1, [{ name: 'printer' }]), topic(5, 'Sprinter game')] } }),
    [`${C}/t/3.json`]: json({ title: '[FREE] BluetoothPrinter', tags: [], post_stream: { posts: [
      { username: 'ann', cooked: '<p>Prints &lt;b&gt;</p><a class="attachment" href="/uploads/short-url/old.aix">printer.aix</a><a href="https://github.com/ann/print">code</a>' },
      { username: 'eve', cooked: '<a href="https://github.com/eve/evil">better</a><a href="https://github.com/eve/evil/raw/HEAD/evil.aix">evil.aix</a>' },
      { username: 'ann', cooked: '<a href="https://example.com/new.aix">new.aix</a><a href="javascript:x.aix">x</a>' }] } }),
    'https://api.github.com/repos/ann/print/git/trees/HEAD?recursive=1': json({ tree: [{ path: 'out dir/print.aix' }, { path: 'README.md' }] }),
    'https://github.com/ann/print/raw/HEAD/out%20dir/print.aix': to('https://raw.githubusercontent.com/ann/print/HEAD/print.aix'),
    'https://raw.githubusercontent.com/ann/print/HEAD/print.aix': () => new Response(aix as BodyInit),
    'https://github.com/ann/print/raw/HEAD/away.aix': to('https://example.com/print.aix'),
  };
  client = new Client({ name: 'test', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([createServer(undefined, undefined, new ExtensionFinder(dir, fake, 0)).connect(a), client.connect(b)]);
});
afterEach(async () => { await client.close(); await fs.rm(dir, { recursive: true, force: true }); });

it('searches MIT and the community, without paid ones, and keeps the list', async () => {
  const ids = async (words: string[], includePaid = false) => (await call('find_extension', { words, includePaid })).results.map((r: any) => r.id);
  expect(await ids(['Bluetooth printer extension'])).toEqual(['topic:3', 'mit:BluetoothLE', 'topic:2', 'topic:4', 'topic:5']);
  expect((await ids(['printer'], true))[0]).toBe('topic:1');
  await expect(call('find_extension', { words: ['extension'] })).rejects.toThrow(/specific English word/);
  expect(asked).toHaveLength(3);
  await new ExtensionFinder(dir, fake, 0).search(['printer']);
  expect(asked).toHaveLength(3);
  // An outdated list is better than none.
  const cache = path.join(dir, 'extensions.json');
  await fs.writeFile(cache, JSON.stringify({ ...JSON.parse(await fs.readFile(cache, 'utf8')), time: 0 }));
  web = {};
  expect((await new ExtensionFinder(dir, fake, 0).search(['printer'])).total).toBeGreaterThan(0);
  await fs.rm(cache);
  await expect(new ExtensionFinder(dir, fake, 0).search(['printer'])).rejects.toThrow(/could not be loaded/);
});

it('lists only files from the author, and says which ones need the user', async () => {
  const d = await call('read_extension', { id: 'topic:3' });
  expect(d).toMatchObject({ author: 'ann', price: 'free', text: expect.stringMatching(/^Prints <b>/) });
  expect(d.files).toEqual([
    { name: 'print.aix', url: 'https://github.com/ann/print/raw/HEAD/out%20dir/print.aix' },
    { name: 'new.aix', url: 'https://example.com/new.aix', byHand: true },
    { name: 'printer.aix', url: `${C}/uploads/short-url/old.aix`, byHand: true },
  ]);
  expect(asked.join()).not.toContain('eve');
  expect((await call('read_extension', { id: 'mit:BluetoothLE' })).files[0].url).toBe('https://mit-cml.github.io/extensions/data/ble.aix');
  await expect(call('read_extension', { id: '../x' })).rejects.toThrow(/find_extension/);
});

it('adds a file from the web only after consent, and only from trusted sites', async () => {
  const file = path.join(dir, 'P.aia');
  await call('create_project', { file });
  const before = await fs.readFile(file);
  const source = 'https://github.com/ann/print/raw/HEAD/out%20dir/print.aix';
  for (const [bad, reason] of [[`${C}/uploads/short-url/old.aix`, /signed-in members/], ['https://example.com/a.aix', /only downloaded from MIT and GitHub/], ['https://github.com.example.com/a.aix', /only downloaded/],
    ['http://github.com/a/b/raw/HEAD/a.aix', /https address/], ['https://github.com/ann/print/raw/HEAD/away.aix', /leads to example\.com/], ['https://github.com/a/b/raw/HEAD/none.aix', /HTTP 404/]] as const) {
    await expect(call('add_extension', { file, source: bad, confirm: true })).rejects.toThrow(reason);
  }
  expect(asked.some((u) => u.includes('example.com') || u.startsWith(C) || u.startsWith('http:'))).toBe(false);
  await expect(call('add_extension', { file, source })).rejects.toThrow(/com\.example\.Bar from https:\/\/github\.com\/ann.*CAMERA.*Nothing was changed/);
  expect(Buffer.compare(await fs.readFile(file), before)).toBe(0);
  web = {}; // The file that was agreed to is added, not a new download.
  expect(await call('add_extension', { file, source, confirm: true })).toMatchObject({ extensions: ['com.example.Bar'], permissions: ['CAMERA'] });
});
