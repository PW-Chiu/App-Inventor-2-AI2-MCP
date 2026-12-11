import { expect, it } from 'vitest';
import { NoEmulator } from '../src/device.js';
import { checkSetup, type Probes } from '../src/setup.js';

const good: Probes = {
  node: 'v22.3.0',
  chrome: async () => 'C:/Chrome/chrome.exe',
  site: async () => undefined,
  browser: async () => ({ chrome: 'open', app: 'signedIn' }),
  devices: async () => [{ id: 'emulator-5554', state: 'device', emulator: true, program: 'LDPlayer' }],
  hasCompanion: async () => true,
};
const check = (change: Partial<Probes> = {}) => checkSetup({ ...good, ...change }, '9.9.9');
const status = async (change: Partial<Probes>, item: string) => (await check(change)).checks.find((c) => c.item.startsWith(item));

it('is ready when everything works', async () => {
  const r = await check();
  expect(r.version).toBe('9.9.9');
  expect(r.ready).toBe(true);
  expect(r.checks.map((c) => [c.item, c.status])).toEqual([
    ['Node.js', 'ok'], ['Google Chrome', 'ok'], ['App Inventor website', 'ok'], ['App Inventor account', 'ok'], ['Emulator LDPlayer emulator-5554', 'ok'],
  ]);
});

it('rejects an old Node.js', async () => {
  expect((await status({ node: 'v20.10.0' }, 'Node'))?.status).toBe('problem');
  expect((await status({ node: 'v20.11.0' }, 'Node'))?.status).toBe('ok');
  expect((await status({ node: 'v18.20.0' }, 'Node'))?.fix).toMatch(/20\.11/);
});

it('says how to fix a missing Chrome or an unreachable website', async () => {
  const r = await check({ chrome: async () => { throw new Error('Google Chrome was not found.'); }, site: async () => { throw new Error('fetch failed'); } });
  expect(r.ready).toBe(false);
  expect(r.checks[1]).toMatchObject({ status: 'problem', detail: 'Google Chrome was not found.', fix: expect.stringMatching(/CHROME_PATH/) });
  expect(r.checks[2]).toMatchObject({ status: 'problem', detail: expect.stringMatching(/fetch failed/) });
});

it('only notes a closed Chrome, but reports a pending sign-in', async () => {
  const closed = await check({ browser: async () => ({ chrome: 'closed' }) });
  expect(closed.ready).toBe(true);
  expect(closed.checks[3]).toMatchObject({ status: 'note', fix: expect.stringMatching(/connect_app_inventor/) });
  const signIn = await check({ browser: async () => ({ chrome: 'open', app: 'signIn' }) });
  expect(signIn.ready).toBe(false);
  expect(signIn.checks[3]?.fix).toMatch(/Never ask for the password/);
  expect((await status({ browser: async () => ({ chrome: 'open', app: 'notOpen' }) }, 'App Inventor account'))?.status).toBe('note');
});

it('points to the phone when there is no emulator', async () => {
  for (const devices of [async () => { throw new NoEmulator(); }, async () => [], async () => [{ id: 'R58M123', state: 'device', emulator: false }]]) {
    const r = await check({ devices });
    expect(r.ready).toBe(true);
    expect(r.checks.at(-1)).toMatchObject({ item: 'Emulator', status: 'note', fix: expect.stringMatching(/QR code/) });
  }
});

it('reports emulators that are not ready or lack the AI Companion', async () => {
  const r = await check({
    devices: async () => [
      { id: 'emulator-5554', state: 'device', emulator: true, program: 'LDPlayer' },
      { id: 'emulator-5556', state: 'offline', emulator: true },
      { id: '127.0.0.1:5565', state: 'unauthorized', emulator: true, program: 'BlueStacks' },
    ],
    hasCompanion: async () => false,
  });
  expect(r.ready).toBe(false);
  expect(r.checks.slice(4).map((c) => [c.item, c.status, c.fix?.slice(0, 20)])).toEqual([
    ['Emulator LDPlayer emulator-5554', 'problem', 'Install "MIT AI2 Com'],
    ['Emulator emulator-5556', 'problem', 'Wait until Android h'],
    ['Emulator BlueStacks 127.0.0.1:5565', 'problem', 'Accept the question '],
  ]);
});

it('turns an unexpected adb error into a problem instead of failing', async () => {
  const r = await check({ devices: async () => { throw new Error('adb devices failed: boom'); } });
  expect(r.checks.at(-1)).toMatchObject({ item: 'Emulator', status: 'problem', detail: 'adb devices failed: boom' });
});

it('reports the version and how to get a newer one', async () => {
  const at = (u: Awaited<ReturnType<NonNullable<Probes['update']>>>) => status({ update: async () => u }, 'Version');
  expect(await at({ current: '0.4.0', kind: 'package', latest: '0.4.0' })).toMatchObject({ status: 'ok', detail: '0.4.0, the newest.' });
  expect(await at({ current: '0.4.0', kind: 'package', latest: '0.5.0' })).toMatchObject({ status: 'note', fix: expect.stringMatching(/\.mcpb/) });
  expect(await at({ current: '0.4.0', kind: 'git', latest: '0.5.0', installed: '0.5.0' })).toMatchObject({ status: 'note', fix: expect.stringMatching(/Restart/) });
  expect(await at({ current: '0.4.0', kind: 'git', error: 'fetch failed' })).toMatchObject({ status: 'note', detail: expect.stringMatching(/fetch failed/) });
  expect((await check({ update: async () => ({ current: '0.4.0', kind: 'git', error: 'x' }) })).ready).toBe(true);
});
