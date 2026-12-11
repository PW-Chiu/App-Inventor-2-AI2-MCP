// Checks what the user has to prepare before the other tools work, without opening any window.
import { NoEmulator } from './device.js';
import { DOWNLOAD, compareVersions, type UpdateStatus } from './update.js';

export type Status = 'ok' | 'problem' | 'note';
export interface Check { item: string; status: Status; detail: string; fix?: string }
export type BrowserState = { chrome: 'closed' } | { chrome: 'open'; app: 'signedIn' | 'signIn' | 'notOpen' };
export interface Device { id: string; state: string; emulator: boolean; program?: string }

/** Everything the check looks at, so that tests can replace it. */
export interface Probes {
  node: string;
  chrome(): Promise<string>;
  site(): Promise<void>;
  browser(): Promise<BrowserState>;
  devices(): Promise<Device[]>;
  hasCompanion(device: string): Promise<boolean>;
  update?(): Promise<UpdateStatus>;
}

const NODE = [20, 11] as const;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function node(version: string): Check {
  const [major = 0, minor = 0] = version.replace(/^v/, '').split('.').map(Number);
  const ok = major > NODE[0] || (major === NODE[0] && minor >= NODE[1]);
  return ok
    ? { item: 'Node.js', status: 'ok', detail: version }
    : { item: 'Node.js', status: 'problem', detail: `${version} is too old.`, fix: `Install Node.js ${NODE.join('.')} or later. With the Claude desktop app, update the app instead.` };
}

async function chrome(p: Probes): Promise<Check> {
  try {
    return { item: 'Google Chrome', status: 'ok', detail: await p.chrome() };
  } catch (e) {
    return { item: 'Google Chrome', status: 'problem', detail: message(e), fix: 'Install Google Chrome from google.com/chrome, or set the CHROME_PATH environment variable to chrome.exe.' };
  }
}

async function site(p: Probes): Promise<Check> {
  try {
    await p.site();
    return { item: 'App Inventor website', status: 'ok', detail: 'Reachable.' };
  } catch (e) {
    return { item: 'App Inventor website', status: 'problem', detail: `Not reachable: ${message(e)}`, fix: 'Check the internet connection. A school or company network may block the site.' };
  }
}

async function account(p: Probes): Promise<Check> {
  const item = 'App Inventor account';
  try {
    const s = await p.browser();
    if (s.chrome === 'closed') return { item, status: 'note', detail: 'Not checked: the App Inventor Chrome window is not open.', fix: 'connect_app_inventor opens it. The user signs in there by hand, only the first time.' };
    if (s.app === 'signedIn') return { item, status: 'ok', detail: 'Signed in.' };
    if (s.app === 'signIn') return { item, status: 'problem', detail: 'The Chrome window is waiting for the user to sign in.', fix: 'The user signs in by hand in that window. Never ask for the password.' };
    return { item, status: 'note', detail: 'Chrome is open, but App Inventor is not.', fix: 'connect_app_inventor opens it again.' };
  } catch (e) {
    return { item, status: 'problem', detail: message(e), fix: 'Close the App Inventor Chrome window and call connect_app_inventor.' };
  }
}

async function emulators(p: Probes): Promise<Check[]> {
  const phone = 'Without an emulator, connect_companion shows a QR code that the user scans with MIT AI2 Companion on their own phone.';
  let all: Device[];
  try {
    all = await p.devices();
  } catch (e) {
    if (e instanceof NoEmulator) return [{ item: 'Emulator', status: 'note', detail: e.message, fix: phone }];
    return [{ item: 'Emulator', status: 'problem', detail: message(e) }];
  }
  const found = all.filter((d) => d.emulator);
  if (!found.length) {
    return [{ item: 'Emulator', status: 'note', detail: 'No emulator is running.', fix: `To use one, start it and turn on ADB debugging if it has such a setting (LDPlayer: Settings > Other settings > ADB debugging > local connection). ${phone}` }];
  }
  return Promise.all(found.map(async (d): Promise<Check> => {
    const item = `Emulator ${d.program ?? ''} ${d.id}`.replace(/\s+/g, ' ');
    if (d.state === 'offline') return { item, status: 'problem', detail: 'Still starting, or not answering.', fix: 'Wait until Android has started, then check again. If that does not help, restart the emulator.' };
    if (d.state === 'unauthorized') return { item, status: 'problem', detail: 'It has not allowed this computer yet.', fix: 'Accept the question about USB debugging in the emulator.' };
    if (d.state !== 'device') return { item, status: 'problem', detail: `State: ${d.state}.` };
    try {
      return await p.hasCompanion(d.id)
        ? { item, status: 'ok', detail: 'Ready, with MIT AI2 Companion installed.' }
        : { item, status: 'problem', detail: 'MIT AI2 Companion is not installed.', fix: 'Install "MIT AI2 Companion" from the Play Store in the emulator.' };
    } catch (e) {
      return { item, status: 'problem', detail: message(e) };
    }
  }));
}

function versionCheck(u: UpdateStatus): Check {
  const item = 'Version';
  if (u.installed) return { item, status: 'note', detail: `${u.current} is running; ${u.installed} was just installed.`, fix: 'Restart this AI app to use the new version.' };
  if (u.error) return { item, status: 'note', detail: `${u.current}. Looking for updates failed: ${u.error}` };
  if (u.disabled || !u.latest) return { item, status: 'ok', detail: u.current };
  if (compareVersions(u.latest, u.current) <= 0) return { item, status: 'ok', detail: `${u.current}, the newest.` };
  return { item, status: 'note', detail: `${u.current} is running; ${u.latest} is out.`, fix: u.kind === 'package'
    ? `Download ${DOWNLOAD} and drag it onto Settings > Extensions in the Claude desktop app.`
    : 'Another running copy of this server is installing it. Restart this AI app in a few minutes.' };
}

/** Runs all checks at the same time. `ready` means that nothing has to be fixed; notes are fine. */
export async function checkSetup(p: Probes, version: string): Promise<{ version: string; ready: boolean; checks: Check[]; next: string }> {
  const [c, s, a, v] = await Promise.all([chrome(p), site(p), account(p), p.update?.().then(versionCheck)]);
  const checks = [node(p.node), c, s, a, ...v ? [v] : [], ...await emulators(p)];
  const ready = checks.every((c) => c.status !== 'problem');
  return {
    version, ready, checks,
    next: 'Tell the user in their language and in simple words what works and, for each problem, what to do. Notes are not errors: say them only if they matter for what the user wants to do. '
      + 'If the user reports a bug, they can open an issue on GitHub and include this version and these results.',
  };
}
