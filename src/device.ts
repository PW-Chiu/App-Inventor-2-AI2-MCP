// Runs built apps in an Android emulator through adb.
//
// An emulator may hold the user's own apps and accounts, so input is only sent while the app under
// test is in front. Phones are refused unless the user allows them.
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { DOMParser, type Element } from '@xmldom/xmldom';
import { addresses, adbPrograms, ownersOf, windowsHost, type Host, type Survey } from './emulators.js';
import { exists } from './project.js';

export type Adb = (args: string[], timeout?: number) => Promise<Buffer>;
export interface ScreenItem { text?: string; type: string; x: number; y: number; clickable?: true; checked?: true; focused?: true; disabled?: true }
export interface Screen { package: string; inFront: boolean; items: ScreenItem[]; note?: string; crash?: string }
export type Action =
  | { op: 'tap'; text?: string | undefined; nth?: number | undefined; x?: number | undefined; y?: number | undefined }
  | { op: 'type'; text: string }
  | { op: 'clear' }
  | { op: 'key'; key: 'back' | 'enter' }
  | { op: 'swipe'; direction: 'up' | 'down' | 'left' | 'right' }
  | { op: 'wait'; seconds: number };

const COMPANION = 'edu.mit.appinventor.aicompanion3';

// Parts of Android that show dialogs on behalf of the app, such as permission requests.
const HELPERS = /^(com\.(google\.)?android\.(packageinstaller|permissioncontroller)|android)$/;
const isEmulator = (serial: string) => /^(emulator-\d+|(127\.0\.0\.1|localhost):\d+)$/.test(serial);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const quote = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;

// LDPlayer's own folder, which holds adb.exe and ldconsole.exe.
const ldFolders = process.platform === 'win32' ? ['C:', 'D:', 'E:'].flatMap((d) => [`${d}/LDPlayer/LDPlayer9`, `${d}/Program Files/LDPlayer/LDPlayer9`]) : [];

// What was running when devices were last looked for.
let running: Survey | undefined;
const realHost: Host = { ...windowsHost, survey: async () => running = await windowsHost.survey() };

async function findAdb(): Promise<string> {
  if (process.env.ADB_PATH) return process.env.ADB_PATH;
  for (const program of adbPrograms(running ?? await realHost.survey())) if (await exists(program)) return program;
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const sdks = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android/Sdk'),
    path.join(os.homedir(), 'Library/Android/sdk'), path.join(os.homedir(), 'Android/Sdk')].filter((d) => !!d).map((d) => path.join(d!, 'platform-tools'));
  // An emulator's own adb comes first: mixing adb versions makes them restart each other's server.
  for (const d of [...ldFolders, ...sdks]) if (await exists(path.join(d, exe))) return path.join(d, exe);
  return exe; // Leave it to the PATH.
}

/** Runs LDPlayer's control program. Resolves to undefined if LDPlayer is not installed. */
export type LdConsole = (args: string[]) => Promise<string | undefined>;
const realLdConsole: LdConsole = async (args) => {
  const open = running?.programs.filter((p) => p.path && /^dnplayer$/i.test(p.name)).map((p) => path.dirname(p.path)) ?? [];
  for (const d of [...open, ...process.env.ADB_PATH ? [path.dirname(process.env.ADB_PATH)] : [], ...ldFolders]) {
    const program = path.join(d, 'ldconsole.exe');
    if (!await exists(program)) continue;
    return new Promise((resolve, reject) => {
      execFile(program, args, { timeout: 15_000, windowsHide: true }, (error, stdout) => error ? reject(new Error('LDPlayer did not accept the text.')) : resolve(stdout));
    });
  }
  return undefined;
};

const NO_EMULATOR = 'No emulator is connected. To use one, the user must start it and turn on ADB debugging if it has such a setting (LDPlayer: Settings > Other settings > ADB debugging > local connection; BlueStacks: Settings > Advanced > Android Debug Bridge).';

/** Nothing to test on was found. The user can still use their own phone. */
export class NoEmulator extends Error {
  constructor(message = NO_EMULATOR) { super(message); }
}

const realAdb: Adb = async (args, timeout = 30_000) => {
  const adb = await findAdb();
  return new Promise((resolve, reject) => {
    execFile(adb, args, { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, timeout, windowsHide: true }, (error, stdout, stderr) => {
      if (!error) resolve(stdout);
      else if ((error as NodeJS.ErrnoException).code === 'ENOENT') reject(new NoEmulator('No emulator is running, or adb was not found. If the user has an emulator, they must start it, or set the ADB_PATH environment variable to the adb program of the emulator or Android SDK.'));
      else reject(new Error(`adb ${args.slice(0, 4).join(' ')} failed: ${(stderr.toString() || stdout.toString() || error.message).trim().slice(0, 600)}`));
    });
  });
};

export class Devices {
  /** The app under test on each device. */
  private readonly apps = new Map<string, string>();
  private last: string | undefined;
  constructor(private readonly adb: Adb = realAdb, private readonly pause = 700, private readonly ldConsole: LdConsole = realLdConsole, private readonly host: Host = realHost) {}

  /** Connects adb to running emulators that it does not find by itself, and returns what is running. */
  private async discover(): Promise<Survey> {
    const survey = await this.host.survey();
    const wanted = addresses(survey);
    if (!wanted.length) return survey;
    const before = new Set((await this.list()).map((d) => d.id));
    // The first instance of BlueStacks may already be there under its other name.
    const missing = wanted.filter((a) => !before.has(a) && !before.has(`emulator-${Number(a.split(':')[1]) - 1}`));
    if (!missing.length) return survey;
    await Promise.all(missing.map((a) => this.adb(['connect', a], 10_000).catch(() => undefined)));
    const bad = async () => (await this.list()).filter((d) => missing.includes(d.id) && d.state === 'offline');
    for (let i = 0; i < 4 && (await bad()).length; i++) await sleep(this.pause);
    // Such a port belongs to something else, or the emulator is still starting.
    for (const d of await bad()) await this.adb(['disconnect', d.id]).catch(() => undefined);
    return survey;
  }

  /** All devices, after looking for emulators, with the name of the emulator if it is known. */
  async find(): Promise<{ id: string; state: string; emulator: boolean; model?: string; program?: string }[]> {
    const survey = await this.discover();
    return (await this.list()).map((d) => {
      const names = d.emulator ? [...new Set(ownersOf(d.id, survey).map((o) => o.emulator))] : [];
      return { ...d, ...(names.length === 1 && { program: names[0]! }) };
    });
  }

  /** Brings the emulator's window to the front. The app runs just as well without, so failing is no problem. */
  private async show(device: string, survey: Survey): Promise<void> {
    try {
      const owners = ownersOf(device, survey);
      // LDPlayer tells which program belongs to which instance.
      const own = owners.some((o) => o.emulator === 'LDPlayer') ? (await this.ldInstance(device))?.process : undefined;
      await this.host.raise(own ? [own] : owners.map((o) => o.id));
    } catch (e) {
      console.error(`The emulator window could not be shown: ${(e as Error).message}`);
    }
  }

  /** LDPlayer's instance n is reachable as emulator-(5554 + 2n) or on port 5555 + 2n. */
  private async ldInstance(device: string): Promise<{ index: string; process: number } | undefined> {
    if (!isEmulator(device)) return undefined;
    const index = String(Math.floor((Number(/\d+$/.exec(device)?.[0]) - 5554) / 2));
    // Fields: index, title, two window handles, whether Android is running, two processes, width, height, density.
    for (const line of (await this.ldConsole(['list2']))?.split(/\r?\n/) ?? []) {
      const m = line.startsWith(`${index},`) && /,\d+,\d+,1,(-?\d+),-?\d+(,\d+){3}\s*$/.exec(line);
      if (m) return { index, process: Number(m[1]) };
    }
    return undefined;
  }

  async list(): Promise<{ id: string; state: string; emulator: boolean; model?: string }[]> {
    const all = (await this.adb(['devices', '-l'])).toString().split(/\r?\n/).slice(1).flatMap((line) => {
      const m = /^(\S+)\s+(device|offline|unauthorized)\b(?:.*\bmodel:(\S+))?/.exec(line);
      return m ? [{ id: m[1]!, state: m[2]!, emulator: isEmulator(m[1]!), ...(m[3] && { model: m[3] }) }] : [];
    });
    // adb can know one emulator under two names.
    return all.filter((d) => { const port = /^(?:127\.0\.0\.1|localhost):(\d+)$/.exec(d.id)?.[1]; return !port || !all.some((o) => o.id === `emulator-${Number(port) - 1}` && o.state === 'device'); });
  }

  private async pick(wanted: string | undefined): Promise<string> {
    const all = await this.list();
    const allowed = all.filter((d) => d.emulator || process.env.APPINVENTOR_ALLOW_PHONE === '1');
    if (wanted !== undefined) {
      const hit = all.find((d) => d.id === wanted);
      if (!hit) throw new Error(`There is no device "${wanted}". Use list_devices.`);
      if (!allowed.includes(hit)) throw new Error('This is not an emulator. To allow real phones, the user must set the environment variable APPINVENTOR_ALLOW_PHONE=1 for this server.');
      if (hit.state !== 'device') throw new Error(`${wanted} is ${hit.state}. If it is still starting, try again shortly.`);
      return wanted;
    }
    const usable = allowed.filter((d) => d.state === 'device');
    if (usable.length === 1) return usable[0]!.id;
    if (usable.length) throw new Error(`Several devices are connected. Choose one: ${usable.map((d) => d.id).join(', ')}.`);
    if (allowed.some((d) => d.state === 'offline')) throw new Error('The emulator is not ready yet. Try again shortly.');
    throw new NoEmulator();
  }

  private async shell(device: string, command: string, timeout?: number): Promise<string> {
    return (await this.adb(['-s', device, 'shell', command], timeout)).toString();
  }

  private async packages(device: string): Promise<Map<string, string>> {
    const lines = (await this.shell(device, 'pm list packages -f -3')).split(/\r?\n/);
    return new Map(lines.flatMap((l) => { const m = /^package:(.*)=([\w.]+)$/.exec(l.trim()); return m ? [[m[2]!, m[1]!]] : []; }));
  }

  /** Installs an .apk file, keeping the data of an older version, and starts it. */
  async run(file: string, wanted?: string): Promise<{ device: string } & Screen> {
    const survey = await this.discover();
    const device = await this.pick(wanted);
    await this.show(device, survey);
    const before = await this.packages(device);
    try {
      await this.adb(['-s', device, 'install', '-r', file], 180_000);
    } catch (e) {
      if (/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test((e as Error).message)) throw new Error('An app with the same name but another signature is already installed. Ask the user to uninstall it in the emulator first; that also deletes its data.');
      throw e;
    }
    // Every installation gets a new folder, which tells us the package without decoding the .apk.
    const installed = [...await this.packages(device)].filter(([p, dir]) => before.get(p) !== dir).map(([p]) => p);
    if (installed.length !== 1) throw new Error('The app was installed, but its package name could not be determined.');
    const app = installed[0]!;
    await this.start(device, app);
    return { device, ...await this.screen(device) };
  }

  private async start(device: string, app: string): Promise<void> {
    await this.shell(device, `am force-stop ${app}; logcat -b crash -c; monkey -p ${app} -c android.intent.category.LAUNCHER 1`);
    this.apps.set(device, app);
    this.last = device;
    for (let i = 0; i < 20 && await this.front(device) !== app; i++) await sleep(this.pause);
    await sleep(this.pause * 2);
  }

  async hasCompanion(device: string): Promise<boolean> {
    return (await this.packages(device)).has(COMPANION);
  }

  /** Chooses a device that has the AI Companion. Its window comes to the front unless `visible` is false. */
  async companionDevice(wanted?: string, visible = true): Promise<string> {
    const survey = await this.discover();
    const device = await this.pick(wanted);
    if (!await this.hasCompanion(device)) throw new Error('The app "MIT AI2 Companion" is not installed in the emulator. Ask the user to install it there, from the Play Store or as described on the App Inventor website. Only if they prefer it, use build_project and run_app instead.');
    if (visible) await this.show(device, survey);
    return device;
  }

  /** Starts the AI Companion and enters a connection code. */
  async enterCode(device: string, code: string): Promise<void> {
    await this.start(device, COMPANION);
    for (let i = 0; i < 10; i++) {
      const { items } = await this.screen(device);
      const box = items.find((t) => t.type === 'EditText');
      // The buttons are pictures without a text. The one for connecting comes right after the box.
      const button = box && items.filter((t) => t.type === 'Button' && t.y > box.y).sort((a, b) => a.y - b.y)[0];
      if (button) {
        await this.act([{ op: 'tap', x: box.x, y: box.y }, { op: 'clear' }, { op: 'type', text: code }], device);
        // The keyboard may have moved the button.
        const now = (await this.screen(device)).items;
        const typed = now.find((t) => t.type === 'EditText');
        if (typed?.text !== code) throw new Error('The code could not be entered in the AI Companion.');
        const connect = now.filter((t) => t.type === 'Button' && t.y > typed.y).sort((a, b) => a.y - b.y)[0];
        if (!connect) throw new Error('The connect button of the AI Companion is not visible.');
        await this.shell(device, `input tap ${connect.x} ${connect.y}`);
        return;
      }
      await sleep(this.pause);
    }
    throw new Error('The AI Companion does not show the box for the code. Look at the emulator, it may ask for something.');
  }

  /** The package that owns the window in front. Dialogs are named after their title, so names do not tell. */
  private async front(device: string): Promise<string> {
    for (let i = 0; i < 4; i++) {
      const windows = await this.shell(device, 'dumpsys window');
      const id = /mCurrentFocus=Window\{(\w+) /.exec(windows)?.[1];
      const details = id && windows.split(/^ *Window #\d+ /m).slice(1).find((w) => w.startsWith(`Window{${id} `));
      const owner = details && /^ *mOwnerUid=.*\bpackage=([\w.]+)/m.exec(details)?.[1];
      if (owner) return owner;
      await sleep(this.pause / 2); // No window has the focus while one replaces another.
    }
    return '';
  }

  private app(device: string): string {
    const app = this.apps.get(device);
    if (!app) throw new Error('No app is being tested on this device. Call run_app or connect_companion first.');
    return app;
  }

  /** What the app shows now, as a list of texts and controls with their centres in pixels. */
  async screen(wanted = this.last): Promise<Screen> {
    const device = await this.pick(wanted);
    const app = this.app(device);
    const crash = (await this.shell(device, 'logcat -d -v brief -b crash')).split(/\r?\n/).filter((l) => l.startsWith('E/AndroidRuntime'))
      .map((l) => l.replace(/^[^:]*: ?/, '')).join('\n');
    const about = crash.includes(`Process: ${app},`) ? { crash: crash.slice(0, 2000) } : {};
    const front = await this.front(device);
    // Do not read out other apps.
    if (front !== app && !HELPERS.test(front)) return { package: app, inFront: false, items: [], ...about };
    let xml = await this.dump(device);
    if (!xml) {
      await this.stopCursor(device);
      xml = await this.dump(device);
    }
    if (!xml) return { package: app, inFront: true, items: [], note: 'The screen keeps changing, so its contents cannot be listed. Use app_screen with screenshot: true, and tap by x and y.', ...about };
    const items: ScreenItem[] = [];
    for (const n of Array.from(new DOMParser().parseFromString(xml, 'text/xml').getElementsByTagName('node')) as Element[]) {
      const is = (name: string) => n.getAttribute(name) === 'true';
      if (n.getAttribute('package') !== app && !HELPERS.test(n.getAttribute('package') ?? '')) continue;
      const text = n.getAttribute('text') || n.getAttribute('content-desc') || '';
      const type = (n.getAttribute('class') ?? '').split('.').pop()!;
      if (!text && !is('clickable') && type !== 'EditText') continue;
      const [x1, y1, x2, y2] = (n.getAttribute('bounds')?.match(/-?\d+/g) ?? []).map(Number) as [number, number, number, number];
      if (!(x2 > x1 && y2 > y1)) continue;
      items.push({
        ...(text && { text }), type, x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2),
        ...(is('clickable') && { clickable: true }), ...(is('checked') && { checked: true }), ...(is('focused') && { focused: true }), ...(!is('enabled') && { disabled: true }),
      });
    }
    return { package: app, inFront: true, items, ...about };
  }

  /** Android only lists the screen once nothing has changed for a second. That normally takes less than two. */
  private async dump(device: string): Promise<string | undefined> {
    const out = (await this.adb(['-s', device, 'exec-out', 'timeout 4 uiautomator dump /dev/tty 2>&1; true'])).toString();
    return /<hierarchy[\s\S]*<\/hierarchy>/.exec(out)?.[0];
  }

  /**
   * In App Inventor apps, a blinking cursor can cause a new layout every half second, so the screen
   * never settles. Moving the focus out of the text box stops that.
   */
  private async stopCursor(device: string): Promise<void> {
    const focused = async () => /\b\w*EditText\{\w+ \S+ \.F/.exec(await this.shell(device, 'dumpsys activity top'))?.[0];
    const before = await focused();
    if (!before) return;
    await this.shell(device, 'input keyevent KEYCODE_TAB');
    await sleep(this.pause / 2);
    // A box with several lines takes the tab as text.
    if (await focused() === before) await this.shell(device, 'input keyevent KEYCODE_DEL');
  }

  async screenshot(wanted = this.last): Promise<Buffer> {
    const device = await this.pick(wanted);
    const front = await this.front(device);
    if (front !== this.app(device) && !HELPERS.test(front)) throw new Error('The app is not in front. Call run_app to start it again.');
    return this.adb(['-s', device, 'exec-out', 'screencap -p']);
  }

  /** Performs actions in order and returns the resulting screen. */
  async act(actions: Action[], wanted = this.last): Promise<Screen> {
    const device = await this.pick(wanted);
    for (const [i, a] of actions.entries()) {
      try {
        await this.perform(a, device);
      } catch (e) {
        throw new Error(`actions[${i}] (${a.op}): ${(e as Error).message}${i ? ' The actions before it were performed.' : ''}`);
      }
    }
    return this.screen(device);
  }

  async perform(a: Action, device: string): Promise<void> {
    const app = this.app(device);
    if (a.op === 'wait') { await sleep(a.seconds * 1000); return; }
    const front = await this.front(device);
    if (front !== app && !HELPERS.test(front)) throw new Error('The app is not in front, it may have closed or crashed.');
    if (a.op === 'type') await this.type(device, a.text);
    else await this.shell(device, await this.command(device, a));
    await sleep(this.pause);
  }

  private async type(device: string, text: string): Promise<void> {
    if (!text || /[\x00-\x1f\x7f]/.test(text)) throw new Error('The text must not be empty or contain line breaks. Use the enter key for a new line.');
    // Android's input command knows only these characters, and treats %s as a space.
    if (/^[\x20-\x7e]+$/.test(text) && !text.includes('%s')) {
      await this.shell(device, `input text ${quote(text.replaceAll(' ', '%s'))}`);
      return;
    }
    const instance = await this.ldInstance(device);
    if (!instance) throw new Error('Chinese and other text beyond plain English can only be typed in LDPlayer. Use English text for the test, or ask the user to type it.');
    await this.ldConsole(['action', '--index', instance.index, '--key', 'call.input', '--value', text]);
  }

  private async command(device: string, a: Exclude<Action, { op: 'wait' | 'type' }>): Promise<string> {
    switch (a.op) {
      case 'tap': {
        if (a.x !== undefined && a.y !== undefined) return `input tap ${Math.round(a.x)} ${Math.round(a.y)}`;
        if (a.text === undefined) throw new Error('Give either text, or x and y.');
        const { items, note } = await this.screen(device);
        if (note) throw new Error(note);
        const hits = items.filter((t) => t.text === a.text);
        if (!hits.length) throw new Error(`"${a.text}" is not on the screen. Visible: ${items.flatMap((t) => t.text ?? []).join(', ') || 'no text'}.`);
        const best = hits.filter((t) => t.clickable).length === 1 ? hits.filter((t) => t.clickable) : hits;
        if (a.nth !== undefined) {
          if (!best[a.nth - 1]) throw new Error(`"${a.text}" is on the screen only ${best.length} time(s).`);
          return `input tap ${best[a.nth - 1]!.x} ${best[a.nth - 1]!.y}`;
        }
        if (best.length > 1) throw new Error(`"${a.text}" is on the screen ${best.length} times. Use nth, or x and y: ${best.map((t) => `(${t.x}, ${t.y})`).join(', ')}.`);
        return `input tap ${best[0]!.x} ${best[0]!.y}`;
      }
      case 'clear': return `input keyevent KEYCODE_MOVE_END ${'KEYCODE_DEL '.repeat(100)}`;
      case 'key': return `input keyevent ${a.key === 'back' ? 'KEYCODE_BACK' : 'KEYCODE_ENTER'}`;
      case 'swipe': {
        const size = /\bcur=(\d+)x(\d+)/.exec(await this.shell(device, 'dumpsys window displays')); // Respects rotation.
        if (!size) throw new Error('The screen size is unknown.');
        const [w, h] = [Number(size[1]), Number(size[2])];
        const dx = a.direction === 'left' ? -0.3 : a.direction === 'right' ? 0.3 : 0;
        const dy = a.direction === 'up' ? -0.3 : a.direction === 'down' ? 0.3 : 0;
        const at = (f: number, s: number) => Math.round(f * s);
        return `input swipe ${at(0.5 - dx / 2, w)} ${at(0.5 - dy / 2, h)} ${at(0.5 + dx / 2, w)} ${at(0.5 + dy / 2, h)} 300`;
      }
    }
  }
}
