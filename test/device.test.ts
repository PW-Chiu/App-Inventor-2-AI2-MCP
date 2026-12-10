import { beforeEach, expect, it } from 'vitest';
import path from 'node:path';
import { Devices, type Adb } from '../src/device.js';
import { adbPrograms, type Host, type Survey } from '../src/emulators.js';

const APP = 'appinventor.ai_test.Demo';
const node = (text: string, cls: string, bounds: string, extra = '', pkg = APP) =>
  `<node text="${text}" class="android.widget.${cls}" package="${pkg}" content-desc="" enabled="true" bounds="${bounds}" ${extra}/>`;

// A small imitation of a device.
let devices: string, front: string, nodes: string, installed: string | undefined, crash: string, sent: string[], blinking: boolean, focus: string, ld: string | undefined;
let installs = 0;
let survey: Survey, raised: number[][];
const host: Host = { survey: async () => survey, raise: async (w) => { raised.push(w); } };
const program = (name: string, id = 0, folder = 'C:/Emu') => ({ name, id, path: `${folder}/${name}.exe` });
const adb: Adb = async (args) => {
  const text = args.join(' ');
  const answer = () => {
    if (args[0] === 'connect') { sent.push(text); devices += `\n${args[1]} ${args[1]!.endsWith('2') ? 'offline' : 'device'}`; return ''; }
    if (args[0] === 'disconnect') { sent.push(text); devices = devices.replace(`\n${args[1]} offline`, ''); return ''; }
    if (args[0] === 'devices') return `List of devices attached\r\n${devices}\r\n`;
    if (args[2] === 'install') { installed = `/data/app/${APP}-${++installs}==/base.apk`; sent.push('install'); return 'Success'; }
    if (text.includes('pm list')) return `package:/data/app/other-1==/base.apk=com.other\n${installed ? `package:${installed}=${APP}\n` : ''}`;
    if (text.includes('uiautomator')) return blinking && focus === 'EditText' ? 'ERROR: could not get idle state.' : `<?xml version='1.0'?><hierarchy rotation="0">${nodes}</hierarchy>\n`;
    if (text.includes('dumpsys window displays')) return 'init=1000x2000 280dpi cur=2000x1000 app=2000x1000';
    if (text.includes('dumpsys window')) return `  Window #0 Window{aa u0 StatusBar}:\n    mOwnerUid=1 package=com.android.systemui appop=NONE\n  Window #1 Window{bb u0 ${APP}}:\n    mOwnerUid=2 mShowToOwnerOnly=true package=${front} appop=NONE\n  mCurrentFocus=Window{bb u0 ${APP}}\n`;
    if (text.includes('dumpsys activity')) return `  android.widget.${focus}{12ab VFED..CL. .F...... 0,0-1,1}`;
    if (text.includes('logcat -d')) return crash;
    if (text.includes('screencap')) return 'PNG';
    if (text.includes('input ')) { sent.push(args.at(-1)!); if (text.includes('KEYCODE_TAB')) focus = 'Button'; }
    return '';
  };
  return Buffer.from(answer());
};

let d: Devices;
beforeEach(() => {
  devices = 'emulator-5554          device product:x model:Pixel transport_id:1';
  front = APP; installed = undefined; crash = ''; sent = []; blinking = false; focus = 'EditText';
  nodes = node('添加', 'Button', '[0,0][100,50]', 'clickable="true"') + node('', 'EditText', '[0,50][100,100]') + node('', 'FrameLayout', '[0,0][9,9]') + node('secret', 'TextView', '[0,0][9,9]', '', 'com.other');
  ld = '0,First,1,1,0,-1,-1,1920,1080,280\r\n1,Second, with comma,264460,264266,1,7928,22664,1920,1080,280\r\n';
  survey = { programs: [], ports: [] }; raised = [];
  d = new Devices(adb, 1, async (args) => { if (args[0] !== 'list2') sent.push(args.join(' ')); return ld; }, host);
});

it('starts an app, also when it was installed before, and lists only its own controls', async () => {
  for (let i = 0; i < 2; i++) {
    expect(await d.run('C:/x.apk')).toEqual({ device: 'emulator-5554', package: APP, inFront: true, items: [{ text: '添加', type: 'Button', x: 50, y: 25, clickable: true }, { type: 'EditText', x: 50, y: 75 }] });
  }
});

it('chooses the device carefully', async () => {
  devices = 'R58N123 device model:Phone';
  await expect(d.run('x.apk')).rejects.toThrow(/No emulator/);
  await expect(d.run('x.apk', 'R58N123')).rejects.toThrow(/not an emulator/);
  devices = 'emulator-5554 offline';
  await expect(d.run('x.apk')).rejects.toThrow(/not ready/);
  devices = 'emulator-5554 device\nemulator-5556 device';
  await expect(d.run('x.apk')).rejects.toThrow(/Several/);
  await expect(d.run('x.apk', 'nope')).rejects.toThrow(/no device/);
  expect(sent).toEqual([]);
});

it('sends input safely', async () => {
  await expect(d.act([{ op: 'key', key: 'back' }])).rejects.toThrow(/run_app or connect_companion first/);
  await d.run('x.apk');
  sent = [];
  await d.act([{ op: 'tap', text: '添加' }, { op: 'type', text: "it's; $(reboot) `x`" }, { op: 'swipe', direction: 'up' }, { op: 'key', key: 'enter' }]);
  expect(sent).toEqual(['input tap 50 25', "input text 'it'\\''s;%s$(reboot)%s`x`'", 'input swipe 1000 650 1000 350 300', 'input keyevent KEYCODE_ENTER']);
  await expect(d.act([{ op: 'tap', text: 'secret' }])).rejects.toThrow(/not on the screen/);
  nodes += node('添加', 'Button', '[0,200][100,250]', 'clickable="true"');
  await expect(d.act([{ op: 'tap', text: '添加' }])).rejects.toThrow(/2 times.*\(50, 25\), \(50, 225\)/);
});

it('types any language through the matching LDPlayer instance', async () => {
  for (const device of ['emulator-5556', '127.0.0.1:5557']) {
    devices = `emulator-5554 device\n${device} device`;
    await d.run('x.apk', device);
    sent = [];
    await d.act([{ op: 'type', text: '买 "牛奶"' }, { op: 'type', text: '100%s' }], device);
    expect(sent).toEqual(['action --index 1 --key call.input --value 买 "牛奶"', 'action --index 1 --key call.input --value 100%s']);
  }
  devices = 'emulator-5554 device\nemulator-5556 device';
  await d.run('x.apk', 'emulator-5556');
  await d.run('x.apk', 'emulator-5554');
  sent = [];
  await expect(d.act([{ op: 'type', text: '中文' }], 'emulator-5554')).rejects.toThrow(/only be typed in LDPlayer/); // Not running.
  await expect(d.act([{ op: 'type', text: 'a\nb' }], 'emulator-5554')).rejects.toThrow(/line breaks/);
  ld = undefined;
  await expect(d.act([{ op: 'type', text: '中文' }], 'emulator-5556')).rejects.toThrow(/only be typed in LDPlayer/);
  expect(sent).toEqual([]);
});

it('neither reads nor touches other apps, even behind a misleading window title', async () => {
  await d.run('x.apk');
  front = 'com.other';
  sent = [];
  expect(await d.screen()).toEqual({ package: APP, inFront: false, items: [] });
  await expect(d.act([{ op: 'tap', x: 1, y: 1 }])).rejects.toThrow(/not in front/);
  await expect(d.screenshot()).rejects.toThrow(/not in front/);
  expect(sent).toEqual([]);
});

it('reads the screen although a blinking cursor keeps it busy', async () => {
  await d.run('x.apk');
  blinking = true; focus = 'EditText';
  expect((await d.screen()).items).toHaveLength(2);
});

it('reports only crashes of the app', async () => {
  await d.run('x.apk');
  crash = 'E/AndroidRuntime( 12): FATAL EXCEPTION: main\nE/AndroidRuntime( 12): Process: com.other, PID: 12\n';
  expect((await d.screen()).crash).toBeUndefined();
  crash = crash.replace('com.other', APP);
  expect((await d.screen()).crash).toBe(`FATAL EXCEPTION: main\nProcess: ${APP}, PID: 12`);
});

it('enters the code in the AI Companion, whose buttons have no text', async () => {
  const companion = 'edu.mit.appinventor.aicompanion3';
  await expect(d.companionDevice()).rejects.toThrow(/not installed/);
  const pm: Adb = async (args, t) => args.at(-1)!.includes('pm list') ? Buffer.from(`package:/data/app/c-1==/base.apk=${companion}\n`) : adb(args, t);
  const c = new Devices(async (args, t) => {
    const command = args.at(-1)!;
    if (command.includes('input text')) nodes = screen(/'(.*)'/.exec(command)![1]!, -20); // The keyboard moves everything up.
    return pm(args, t);
  }, 1, undefined, host);
  const screen = (code: string, dy = 0) => [['', 'Button', 200], ['', 'Button', 150], [code, 'EditText', 100], ['', 'Button', 20]]
    .map(([text, cls, y]) => node(text as string, cls as string, `[0,${y as number + dy}][100,${y as number + dy + 20}]`, 'clickable="true"', companion)).join('');
  front = companion;
  nodes = screen('Six Character Code');
  expect(await c.companionDevice()).toBe('emulator-5554');
  await c.enterCode('emulator-5554', 'abcdef');
  expect([sent[0], sent.at(-2), sent.at(-1)]).toEqual(['input tap 50 110', "input text 'abcdef'", 'input tap 50 140']);
  nodes = node('Update needed', 'TextView', '[0,0][9,9]', '', companion);
  await expect(c.enterCode('emulator-5554', 'abcdef')).rejects.toThrow(/does not show the box/);
});

it('finds emulators that adb does not look for', async () => {
  for (const [name, ports, expected, label] of [
    ['Nox', [62001, 62025, 80], ['127.0.0.1:62001', '127.0.0.1:62025'], 'NoxPlayer'], ['MuMuNxDevice', [16384, 16416, 16400], ['127.0.0.1:16384', '127.0.0.1:16416'], 'MuMu Player'],
    ['NemuPlayer', [7555], ['127.0.0.1:7555'], 'MuMu Player'], ['MEmu', [21503, 21513, 21504], ['127.0.0.1:21503', '127.0.0.1:21513'], 'MEmu'], ['HD-Player', [5555, 5565], ['127.0.0.1:5555', '127.0.0.1:5565'], 'BlueStacks'],
  ] as const) {
    devices = '';
    sent = [];
    survey = { programs: [program(name, 7)], ports: [...ports] };
    expect((await d.find()).map((x) => [x.id, x.program])).toEqual(expected.map((e) => [e, label]));
    expect(sent).toEqual(expected.map((e) => `connect ${e}`));
    await d.find();
    expect(sent).toHaveLength(expected.length); // Not again.
  }
  // Ports alone prove nothing, and LDPlayer needs no help.
  devices = 'emulator-5554 device';
  sent = [];
  survey = { programs: [program('dnplayer')], ports: [5555, 62001, 16384] };
  expect(await d.find()).toMatchObject([{ id: 'emulator-5554', program: 'LDPlayer' }]);
  expect(sent).toEqual([]);
  // A port that does not answer like a device is given up.
  survey = { programs: [program('Nox')], ports: [62001, 62032] };
  expect((await d.find()).map((x) => x.id)).toEqual(['emulator-5554', '127.0.0.1:62001']);
  expect(sent).toContain('disconnect 127.0.0.1:62032');
});

it('shows the right emulator window, and continues on the same device', async () => {
  survey = { programs: [program('dnplayer', 1), program('dnplayer', 7928), program('Nox', 9)], ports: [62001] };
  devices = 'emulator-5556 device\n127.0.0.1:5557 device'; // Two names of the same one.
  await expect(d.run('x.apk')).rejects.toThrow(/Several.*emulator-5556, 127\.0\.0\.1:62001/);
  expect(raised).toEqual([]);
  await d.run('x.apk', 'emulator-5556');
  await d.run('x.apk', '127.0.0.1:62001');
  expect(raised).toEqual([[7928], [9]]);
  expect((await d.screen()).inFront).toBe(true);
  d = new Devices(adb, 1, async () => ld, { ...host, raise: async () => { throw new Error('no'); } });
  expect((await d.run('x.apk', 'emulator-5556')).inFront).toBe(true);
});

it('prefers the adb that is already running, then the one of the open emulator', () => {
  expect(adbPrograms({ programs: [program('Nox', 1, 'D:/Nox/bin'), program('adb', 0, 'E:/sdk'), program('HD-Player', 1, '')], ports: [] }).map((p) => p.replaceAll('\\', '/')))
    .toEqual(['E:/sdk/adb.exe', path.resolve('D:/Nox/bin/nox_adb.exe').replaceAll('\\', '/'), path.resolve('/HD-Adb.exe').replaceAll('\\', '/')]);
});
