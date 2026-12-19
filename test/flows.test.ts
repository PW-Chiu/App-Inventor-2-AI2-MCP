import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Action, Devices, Screen } from '../src/device.js';
import { FlowStore, describeProblem, describeStep, fileKey, runFlow, type Flow } from '../src/flows.js';
import { manualHtml } from '../src/manual.js';

let dir: string;
beforeAll(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'flows-')); });
afterAll(() => fs.rm(dir, { recursive: true, force: true }));

const see = (text: string) => ({ op: 'see' as const, text });

it('keeps tests by name and in order', async () => {
  const store = new FlowStore(dir);
  expect(await store.list('1')).toEqual([]);
  await store.save('1', [{ name: 'a', steps: [see('1')] }, { name: 'b', steps: [see('2')] }]);
  await store.save('1', [{ name: 'a', steps: [see('3')] }, { name: 'c', steps: [see('4')] }]);
  expect((await store.list('1')).map((f) => [f.name, (f.steps[0] as { text: string }).text])).toEqual([['a', '3'], ['b', '2'], ['c', '4']]);
  expect((await store.save('1', [], ['b'])).map((f) => f.name)).toEqual(['a', 'c']);
  expect(() => store.save('1', [{ name: 'x', steps: [{ op: 'clear' }] }])).toThrow(/checks nothing/);
  await expect(store.save('1', [], ['zzz'])).rejects.toThrow(/no test "zzz"/);
  await expect(store.list('../../secret')).rejects.toThrow(/project id/);
});

it('keeps the tests of an .aia file under its path', async () => {
  const store = new FlowStore(dir);
  const key = fileKey(path.join(dir, 'App.aia'));
  expect(key).toMatch(/^file-[0-9a-f]{16}$/);
  if (process.platform === 'win32') expect(fileKey(path.join(dir, 'APP.AIA'))).toBe(key);
  await store.save(key, [{ name: 'a', steps: [see('1')] }]);
  expect((await store.list(key)).map((f) => f.name)).toEqual(['a']);
});

/** A counter that takes a moment to show its number. */
function counter(extra: Partial<Screen> = {}) {
  let n = 0, looks = 0;
  const screen = async (): Promise<Screen> => ({ package: 'x', inFront: true, items: [{ text: ++looks % 2 ? '…' : `n=${n}`, type: 'TextView', x: 1, y: 1 }], ...extra });
  const perform = async (a: Action) => { if (a.op === 'tap' && a.text !== 'Add') throw new Error(`"${a.text}" is not on the screen. Visible: Add.`); n++; };
  return { screen, perform } as unknown as Devices;
}
const run = (devices: Devices, steps: Flow['steps'], onStep?: (i: number) => Promise<void>) => runFlow(devices, 'd', { name: 't', steps }, { patience: 40, ...onStep && { onStep } });

it('waits for what a test expects, and names the step that fails', async () => {
  const seen: number[] = [];
  expect(await run(counter(), [{ op: 'tap', text: 'Add' }, see('n=1'), { op: 'notSee', text: 'n=0' }], async (i) => { seen.push(i); })).toMatchObject({ passed: true });
  expect(seen).toEqual([0, 1, 2]);
  expect(await run(counter(), [{ op: 'see', text: 'n=', part: true }])).toMatchObject({ passed: true });
  expect(await run(counter(), [{ op: 'tap', text: 'Add' }, see('n=2')])).toMatchObject({ passed: false, failedStep: 2, problem: '"n=2" is not on the screen.' });
  expect(await run(counter(), [{ op: 'tap', text: 'Gone' }, see('n=0')])).toMatchObject({ passed: false, failedStep: 1, problem: expect.stringMatching(/"Gone" is not/) });
});

it('notices crashes and runtime errors that no step looks for', async () => {
  expect(await run(counter({ crash: 'FATAL' }), [{ op: 'tap', text: 'Add' }])).toMatchObject({ passed: false, problem: 'The app crashed: FATAL' });
  expect(await run(counter({ items: [{ text: 'Runtime Error', type: 'TextView', x: 1, y: 1 }] }), [{ op: 'tap', text: 'Add' }])).toMatchObject({ passed: false, problem: expect.stringMatching(/runtime error/) });
});

it('explains steps and problems in Traditional Chinese', () => {
  const flow: Flow = { name: 't', steps: [{ op: 'tap', text: '新增', nth: 2 }, see('牛奶')] };
  expect(flow.steps.map((s) => describeStep(s, 'zh-TW'))).toEqual(['點第 2 個「新增」', '確認畫面有「牛奶」']);
  expect(describeProblem({ name: 't', passed: false, seconds: 1, failedStep: 2, problem: '"牛奶" is not on the screen.' }, flow, 'zh-TW')).toBe('畫面上找不到「牛奶」。');
});

it('writes documents in which texts cannot become code, and leaves out empty parts', () => {
  const html = manualHtml({ title: '<script>x</script>', date: 'today', summary: 'a\n\nb', usage: ['one'], screens: [], components: [], blocks: [], tests: [], sections: [{ title: 'More', text: '"quoted" & <b>' }] }, 'en');
  expect(html).not.toMatch(/<script|<b>/);
  expect(html).toContain('<p>a</p><p>b</p>');
  expect([...html.matchAll(/<h2>(.*?)<\/h2>/g)].map((m) => m[1])).toEqual(['How to use it', 'More']);
});
