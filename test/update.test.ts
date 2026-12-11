import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Updater, compareVersions, type UpdateDeps } from '../src/update.js';

let dir: string;
let calls: string[];
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'update-'));
  calls = [];
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

const DAY = 24 * 60 * 60 * 1000;
const deps = (change: Partial<UpdateDeps> = {}): Partial<UpdateDeps> => ({
  root: '/copy', dataDir: dir, disabled: false, now: () => 10 * DAY,
  latest: async () => { calls.push('latest'); return '0.5.0'; },
  run: async (command, args) => { calls.push(`${command} ${args.join(' ')}`); return ''; },
  exists: async () => true, // a git copy
  ...change,
});

it('compares versions by their numbers', () => {
  expect(compareVersions('0.10.0', '0.9.9')).toBe(1);
  expect(compareVersions('v1.2', '1.2.0')).toBe(0);
  expect(compareVersions('0.4.0', '0.4.1')).toBe(-1);
});

it('moves a git copy forward to the release and builds it', async () => {
  const u = new Updater('0.4.0', deps());
  expect(await u.status()).toEqual({ current: '0.4.0', kind: 'git', latest: '0.5.0', installed: '0.5.0' });
  expect(calls).toEqual(['latest', 'git status --porcelain --untracked-files=no', 'git fetch --quiet --tags origin', 'git merge --ff-only --quiet v0.5.0',
    'npm install --no-audit --no-fund --loglevel=error', 'npm run build --silent']);
  expect(u.notice()).toMatch(/updated from 0\.4\.0 to 0\.5\.0.*restart/);
  expect(u.notice()).toBeUndefined();
  await expect(fs.access(path.join(dir, 'update.lock'))).rejects.toThrow();
});

it('never overwrites local changes', async () => {
  const u = new Updater('0.4.0', deps({ run: async (c, args) => { calls.push(`${c} ${args[0]}`); return args[0] === 'status' ? ' M src/server.ts\n' : ''; } }));
  const s = await u.status();
  expect(s.installed).toBeUndefined();
  expect(s.error).toMatch(/local changes/);
  expect(calls).toEqual(['latest', 'git status']);
});

it('asks GitHub at most once a day', async () => {
  await new Updater('0.5.0', deps()).check();
  await new Updater('0.5.0', deps({ now: () => 10.5 * DAY })).check();
  expect(calls).toEqual(['latest']);
  await new Updater('0.5.0', deps({ now: () => 11.1 * DAY })).check();
  expect(calls).toEqual(['latest', 'latest']);
});

it('only tells the user about a new installer', async () => {
  const u = new Updater('0.4.0', deps({ exists: async () => false }));
  expect(await u.status()).toEqual({ current: '0.4.0', kind: 'package', latest: '0.5.0' });
  expect(calls).toEqual(['latest']);
  expect(u.notice()).toMatch(/0\.5\.0 .*releases\/latest\/download\/app-inventor-2-mcp\.mcpb/);
});

it('stays quiet when up to date, offline or turned off', async () => {
  const same = new Updater('0.5.0', deps());
  await same.check();
  expect(same.notice()).toBeUndefined();
  const offline = new Updater('0.4.0', deps({ now: () => 20 * DAY, latest: async () => { throw new Error('fetch failed'); } }));
  expect((await offline.status()).error).toBe('fetch failed');
  expect(offline.notice()).toBeUndefined();
  const off = new Updater('0.4.0', deps({ disabled: true }));
  expect(await off.status()).toEqual({ current: '0.4.0', kind: 'git', disabled: true });
  expect(calls).toEqual(['latest']);
});

it('leaves the update to a copy that is already installing it', async () => {
  await fs.writeFile(path.join(dir, 'update.lock'), '1');
  const busy = new Updater('0.4.0', deps({ now: () => Date.now() }));
  expect((await busy.status()).installed).toBeUndefined();
  expect(calls).toEqual(['latest']);
});
