// Runs the website tools against a small imitation of App Inventor in a real, headless Chrome.
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { buffer } from 'node:stream/consumers';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { unzipSync, zipSync } from 'fflate';
import { chromium } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseWorkspace, serializeWorkspace } from '../src/blocks.js';
import { AppInventorBrowser } from '../src/browser.js';
import { Devices, NoEmulator } from '../src/device.js';
import { Project, exists } from '../src/project.js';
import { createServer } from '../src/server.js';

let adb: (args: string[]) => Buffer = () => Buffer.from('');

const chrome = (await Promise.all([process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].map(async (p) => (p && await exists(p) ? p : undefined)))).find(Boolean);

const aia = Project.create('Demo').toBytes();
const row = (id: number, name: string, origin: string) => `<div class="ode-ProjectRow" data-exporturl="application/octet-stream:${name}.aia:${origin}/ode/download/project-source/${id}">
  <div class="ode-ProjectNameFocusPanel" onclick="openIt(${id})"><div class="gwt-Label ode-ProjectNameLabel">${name}</div></div>
  <div class="ode-ProjectListDate">c${id}</div><div class="ode-ProjectListDate">m${id}</div></div>`;
// Like the real page: the list is hidden while the editor shows, projects open asynchronously, and
// unless told otherwise the page opens the last project by itself, slowly.
const page = (origin: string, projects: Map<number, { name: string; data: Uint8Array }>) => `<!DOCTYPE html><meta charset="utf-8"><title>MIT App Inventor 2</title>
<style>.ode-DialogBox,.menu{position:absolute}</style><div id="bar"></div><div class="ode-AssetTree"></div><div aria-label="Build menu" id="build">Build</div><div aria-label="Connect menu" id="connect">Connect</div>
<div style="display:none">${[...projects].map(([id, p]) => row(id, p.name, origin)).join('')}</div><input id="typing"><script>
  const screens = ${JSON.stringify(Object.fromEntries([...projects].map(([id, p]) => [id, Project.parse(p.data).screens()])))};
  let all = [{}], main;
  window.Blockly = { common: { getMainWorkspace: () => main, setMainWorkspace: (w) => { main = w; } }, Workspace: { getAll: () => all } };
  const workspace = (formName) => {
    const blocks = [{ type: 'text', id: 'a', warning: 'loose' }, { type: 'text', id: 'b', problem: 'bad value' }, { type: 'text', id: 'c' }, { type: 'odd', id: 'd', isBad: true }];
    const ws = { formName, loadComplete: true, getAllBlocks: () => formName.endsWith('Second') ? blocks : [], getWarningHandler: () => handler };
    const handler = { showWarningsToggle: false, determineDuplicateComponentEventHandlers() {}, hideWarnings() {}, checkAllBlocksForWarningsAndErrors() {
      if (main !== ws) throw new Error('wrong main workspace');
      for (const b of blocks) {
        b.hasError = !!b.problem; b.error = b.problem && { getText: () => b.problem }; b.hasWarning = !!b.warning;
        b.getIcon = () => handler.showWarningsToggle && b.warning ? { getText: () => b.warning } : undefined;
      } } };
    return ws;
  };
  function openIt(id, delay = 200) { if (id !== 13) setTimeout(() => { const mine = screens[id].map((s) => workspace(id + '_' + s)); all = all.concat(mine); main = mine[0]; if (id === 15) editor(main); }, delay); }
  if (!location.search.includes('autoload=false')) openIt(12, 600);

  // Buttons react to mouse events only, like App Inventor's.
  const assets = ${JSON.stringify(Object.fromEntries([...projects].map(([id, p]) => [id, Project.parse(p.data).assets().map((a) => a.name)])))};
  const make = (cls, text, parent, pressed) => { const e = document.createElement('div'); e.className = cls; e.textContent = text; parent.append(e); if (pressed) e.onmousedown = pressed; return e; };
  const popup = (items) => { const m = make('menu', '', document.body); for (const [text, run] of items) { const i = make('', text, m); i.setAttribute('role', 'menuitem'); i.onclick = () => { m.remove(); run(); }; } };
  const remove = (query) => fetch('/fake-delete?' + query);
  function draw() {
    const [id, screen] = main ? main.formName.split('_') : [];
    bar.innerHTML = ''; document.querySelector('.ode-AssetTree').innerHTML = '';
    if (!id) return;
    make('ode-TextButton', screen + ' \u25BE', bar, () => popup(screens[id].map((s) => [s, () => { main = all.find((w) => w.formName === id + '_' + s); draw(); }])));
    make('ode-TextButton', 'add', bar, () => { throw new Error('wrong button'); });
    make('ode-TextButton' + (screen === 'Screen1' ? ' ode-TextButton-up-disabled' : ''), 'remove', bar, () => {
      const d = make('ode-DialogBox', '', document.body);
      d.innerHTML = '<input type="text"><input type="checkbox" checked><button>Cancel</button><button class="destructive-action" disabled>Delete</button>';
      const [name, checkpoint] = d.querySelectorAll('input'); const ok = d.querySelector('.destructive-action');
      name.onkeyup = () => { ok.disabled = name.value !== screen; };
      ok.onclick = () => { if (!confirm('Sure?')) return; d.remove(); remove('id=' + id + '&screen=' + screen + '&checkpoint=' + checkpoint.checked); screens[id] = screens[id].filter((s) => s !== screen); main = all.find((w) => w.formName === id + '_Screen1'); draw(); };
    });
    if (main.view) for (const t of ['properties', 'gallery', 'Designer', 'Blocks']) make('ode-TextButton', t, bar).onclick = () => main.view(t === 'Blocks');
    for (const name of assets[id]) {
      const item = make('gwt-TreeItem', '', document.querySelector('.ode-AssetTree'));
      const span = document.createElement('span'); item.append(span);
      span.textContent = name.length > 20 ? name.slice(0, 8) + '...' + name.slice(-9) : name;
      span.onmousedown = () => popup([['Preview', () => {}], ['Delete', () => { if (confirm('Sure?')) { remove('id=' + id + '&asset=' + name); assets[id] = assets[id].filter((a) => a !== name); draw(); } }], ['Download', () => {}]]);
    }
  }
  // Project 15 has an editor that works like the real one: a component tree, cut and paste, and blocks, saved after a delay.
  const live = ${JSON.stringify(projects.has(15) ? { design: Project.parse(projects.get(15)!.data).design('Screen1').Properties, blocks: serializeWorkspace(Project.parse(projects.get(15)!.data).blocks('Screen1')) } : {})};
  window.loads = Math.random();
  function editor(ws) {
    const xmlns = 'https://developers.google.com/blockly/xml';
    const parse = (t) => new DOMParser().parseFromString(t, 'text/xml').documentElement;
    const save = () => { clearTimeout(window.saving); window.saving = setTimeout(() => fetch('/fake-save', { method: 'POST', body: JSON.stringify({ design: live.design, blocks: ws.saveBlocksFile() }) }), 100); };
    let selected = live.design, target = live.design, treeItem;
    const kids = (c) => c.$Components ??= [];
    const find = (n, c = live.design) => c.$Name === n ? c : kids(c).map((k) => find(n, k)).find(Boolean);
    const parent = (n, c = live.design) => kids(c).some((k) => k.$Name === n) ? c : kids(c).map((k) => parent(n, k)).find(Boolean);
    const names = (c) => [c.$Name, ...kids(c).flatMap(names)];
    const box = make('', '', document.body), other = make('gwt-Tree', '', document.body), tree = make('gwt-Tree', '', box), svg = make('', 'blocks', document.body);
    other.innerHTML = '<div role="treeitem">Built-in</div>'; svg.style.display = 'none';
    const drawTree = () => {
      tree.innerHTML = '';
      const add = (c, at) => { const d = make('', '', at); if (c !== live.design) d.dataset.name = c.$Name; const l = make('', c.$Name, d); l.setAttribute('role', 'treeitem');
        l.onclick = () => { if (treeItem === c.$Name) return; treeItem = c.$Name; selected = c; target = c.$Type === 'Form' || c.$Type.endsWith('Arrangement') ? c : parent(c.$Name); drawTree(); }; for (const k of kids(c)) add(k, d); };
      add(live.design, tree);
    };
    drawTree();
    addEventListener('copy', (e) => { e.clipboardData.setData('application/json', JSON.stringify({ $components: [selected], $blocks: [] })); target = selected === live.design ? selected : parent(selected.$Name); });
    addEventListener('cut', () => {
      const gone = names(selected); const p = parent(selected.$Name);
      p.$Components = kids(p).filter((k) => k !== selected); selected = target = live.design;
      ws.blocks = ws.blocks.filter((b) => !gone.some((n) => new XMLSerializer().serializeToString(b.dom).includes('"' + n + '"'))); setTimeout(drawTree, 30); save();
    });
    addEventListener('paste', (e) => {
      for (const c of JSON.parse(e.clipboardData.getData('application/json')).$components) {
        if (c.$Type === 'Form') { for (const [k, v] of Object.entries(c)) if (k[0] !== '$') live.design[k] = v; continue; }
        if (window.refusePaste === c.$Name) continue;
        const at = kids(target).indexOf(selected); kids(target).splice(at < 0 ? kids(target).length : at + 1, 0, c);
        const t = target; setTimeout(() => { selected = c; target = t; drawTree(); }, 30);
      }
      save();
    });
    const block = (dom) => { const b = { dom, id: dom.getAttribute('id'), disposed: false, getParent: () => null, moveBy() {}, getSvgRoot: () => svg,
      getDescendants: () => [b, ...[...dom.querySelectorAll('block')].map((d) => ({ id: d.getAttribute('id'), getSvgRoot: () => svg }))], dispose() {
        // Deleting a procedure deletes its calls everywhere.
        const gone = dom.getAttribute('type')?.startsWith('procedures_def') && dom.querySelector('field')?.textContent;
        ws.blocks = ws.blocks.filter((x) => x !== b && !(gone && [...x.dom.querySelectorAll('block[type^=procedures_call] > field')].some((f) => f.textContent === gone))); save(); } }; return b; };
    ws.blocks = [...parse(live.blocks).children].filter((c) => c.tagName === 'block').map(block);
    Object.assign(ws, { getParentSvg: () => svg, getTopBlocks: () => [...ws.blocks], getBlockById: (i) => ws.blocks.find((b) => b.id === i), getAllBlocks: () => [],
      saveBlocksFile: () => '<xml xmlns="' + xmlns + '">' + ws.blocks.map((b) => new XMLSerializer().serializeToString(b.dom)).join('') + '</xml>',
      getComponentDatabase: () => ({ types_: { Form: { componentInfo: { properties: [{ name: 'BackgroundColor', defaultValue: '&HFFFFFFFF' }] } }, Label: { componentInfo: { properties: [{ name: 'Text', defaultValue: '' }] } } } }) });
    Object.assign(Blockly, { Events: { setGroup() {} }, utils: { xml: { textToDom: parse } }, Xml: { domToBlock: (dom) => { const b = block(dom); ws.blocks.push(b); save(); return b; } } });
    ws.view = (blocks) => { svg.style.display = blocks ? '' : 'none'; box.style.display = blocks ? 'none' : ''; };
    window.staleBlocks = () => { ws.blocks = []; };
  }
  let shown; setInterval(() => { if (main !== shown) { shown = main; draw(); } }, 20);
  // Connecting works like the real page: a code, then states 1 (waiting), 4 (sending files) and 2 (connected).
  window.ReplState = { state: 0 }; window.ACCEPTABLE_COMPANIONS = ['2.81']; window.BlocklyPanel_indicateDisconnect = () => {};
  Blockly.ReplMgr = { startRepl: (already) => { if (already) Object.assign(ReplState, { state: 0, version: undefined }); } };
  connect.onmousedown = () => popup([['Companion', () => { if (!ReplState.state) Object.assign(ReplState, { state: 1, replcode: 'abcdef' }); }], ['Reset', () => { throw new Error('wrong item'); }]]);
  build.onmousedown = () => popup(['apk', 'aab'].map((f) => ['Android (.' + f + ')', async () => {
    const d = make('ode-DialogBox', '', document.body); d.innerHTML = '<p>40%</p><button style="display:none">Dismiss</button>';
    const { ok, log } = await (await fetch('/fake-build?' + f)).json();
    d.querySelector('button').style.display = ''; d.querySelector('button').onclick = () => d.remove();
    if (ok) d.insertAdjacentHTML('afterbegin', '<a class="download-button">x</a>'); else d.querySelector('p').innerText = log;
  }]));
</script>`;

describe.skipIf(!chrome)('website tools', () => {
  let dir: string; let site: http.Server; let client: Client; let browser: AppInventorBrowser;
  let signedIn = false; let expired = false;
  const builds: { ok: boolean; log?: string; delay?: number }[] = []; const deletions: string[] = []; let built = ''; let ignoreDeletes = false;
  let rejectUpload = ''; let onDownload: (() => void) | undefined;
  const projects = new Map([[11, 'Demo'], [12, 'Demo'], [13, 'Stuck'], [14, 'Broken'], [15, 'Live']].map(([id, name]) => [id as number, { name: name as string, data: aia }]));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r: any = await client.callTool({ name, arguments: args });
    if (r.isError) throw new Error(r.content[0].text);
    return JSON.parse(r.content[0].text);
  };
  const cdp = async () => chromium.connectOverCDP(JSON.parse(await fs.readFile(path.join(dir, 'chrome-session.json'), 'utf8')).endpoint);

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ai2-browser-'));
    site = http.createServer(async (req, res) => {
      const origin = `http://${req.headers.host}`;
      if (expired && req.url!.startsWith('/ode/')) return void res.writeHead(412).end();
      if (req.url === '/ode/download/') return void res.writeHead(500).end();
      const id = /project-source\/(\d+)/.exec(req.url!)?.[1];
      if (id) {
        onDownload?.();
        return void (id === '14' ? res.writeHead(500).end() : res.writeHead(200, { 'content-type': 'text/html' }).end(projects.get(Number(id))!.data));
      }
      if (req.url === '/fake-save') {
        const { design, blocks } = JSON.parse((await buffer(req)).toString());
        const p = Project.parse(projects.get(15)!.data);
        p.setDesign('Screen1', { ...p.design('Screen1'), Properties: design });
        p.setBlocks('Screen1', parseWorkspace(blocks));
        projects.get(15)!.data = p.toBytes();
        return void res.writeHead(200).end();
      }
      if (req.url!.startsWith('/fake-build?')) {
        const next = builds.shift() ?? { ok: true };
        await new Promise((r) => { setTimeout(r, next.delay ?? 100); });
        built = `Demo.${req.url!.split('?')[1]}`;
        return void res.writeHead(200).end(JSON.stringify(next));
      }
      if (req.url!.includes('/project-output/')) return void res.writeHead(200, { 'content-disposition': `attachment; filename="${built}"` }).end('PK build');
      if (req.url!.startsWith('/fake-delete?')) {
        const q = new URLSearchParams(req.url!.split('?')[1]);
        deletions.push(req.url!.split('?')[1]!);
        const project = projects.get(Number(q.get('id')))!;
        const gone = (f: string) => (q.has('asset') ? f === `assets/${q.get('asset')}` : /\/(\w+)\.(scm|bky)$/.exec(f)?.[1] === q.get('screen'));
        if (!ignoreDeletes) project.data = zipSync(Object.fromEntries(Object.entries(unzipSync(project.data)).filter(([f]) => !gone(f))));
        return void res.writeHead(200).end();
      }
      const upload = /^\/ode\/upload\/(project|file)\/([^/]+)\/?(.*)$/.exec(req.url!);
      if (upload) {
        const [, kind, target, name] = upload;
        const form = await new Response(await buffer(req), { headers: { 'content-type': req.headers['content-type']! } }).formData();
        const answer = (status: string, info = '') => res.writeHead(200, { 'content-type': 'text/html' }).end(`<pre>[UPLOAD RESPONSE BEGIN]${status}#DELIM#0#DELIM#5#DELIM#${info}[UPLOAD RESPONSE END]</pre>`);
        const data = new Uint8Array(await (form.get(kind === 'project' ? 'uploadProjectArchive' : 'uploadFile') as File).arrayBuffer());
        if (rejectUpload && name!.endsWith(rejectUpload)) { rejectUpload = ''; return void answer('FILE_TOO_LARGE'); }
        if (kind === 'project') { projects.set(77, { name: target!, data }); return void answer('SUCCESS', `77#${target}#YoungAndroid#1#1#0`); }
        const project = projects.get(Number(target))!;
        project.data = zipSync({ ...unzipSync(project.data), [name!]: data });
        return void answer('SUCCESS');
      }
      if (req.url!.startsWith('/login')) return void res.writeHead(200, { 'content-type': 'text/html' }).end('sign in');
      // The real site is slow to redirect, and the tab shows the app's address meanwhile.
      if (!signedIn) return void setTimeout(() => res.writeHead(302, { location: '/login?redirect=/' }).end(), 3500);
      expired = false; // Loading the page starts a new session.
      res.writeHead(200, { 'content-type': 'text/html' }).end(page(origin, projects));
    });
    await new Promise<void>((r) => { site.listen(0, '127.0.0.1', r); });
    browser = new AppInventorBrowser({ url: `http://127.0.0.1:${(site.address() as AddressInfo).port}/`, dataDir: dir, chromePath: chrome!, extraArgs: ['--headless=new'], timeout: 3000, settle: 300 });
    client = new Client({ name: 'test', version: '1' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([createServer(browser, new Devices(async (args) => adb(args), 1, async () => undefined, { survey: async () => ({ programs: [], ports: [] }), raise: async () => {} }), undefined, undefined, undefined, 'website').connect(a), client.connect(b)]);
  }, 30_000);

  afterAll(async () => {
    const b = await cdp().catch(() => undefined);
    if (b) await (await b.newBrowserCDPSession()).send('Browser.close').catch(() => undefined);
    site.closeAllConnections();
    site.close();
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }, 30_000);

  it('asks to connect first', () => expect(call('list_projects')).rejects.toThrow(/connect_app_inventor first/));

  it('leaves signing in to the user', async () => {
    expect(await call('connect_app_inventor')).toMatchObject({ signedIn: false, next: expect.stringMatching(/by hand/) });
    await expect(call('list_projects')).rejects.toThrow(/not signed in/);
  }, 30_000);

  it('notices the sign-in and reuses the same window', async () => {
    signedIn = true;
    const before = await fs.readFile(path.join(dir, 'chrome-session.json'), 'utf8');
    const b = await cdp();
    await b.contexts()[0]!.pages()[0]!.goto(`http://127.0.0.1:${(site.address() as AddressInfo).port}/?locale=zh_TW#11`);
    await b.close();
    expect(await call('connect_app_inventor')).toEqual({ signedIn: true });
    expect(await fs.readFile(path.join(dir, 'chrome-session.json'), 'utf8')).toBe(before);
  }, 30_000);

  it('lists projects, including ones with the same name', async () => {
    const { total, projects } = await call('list_projects', { search: 'demo' });
    expect(total).toBe(5);
    expect(projects).toEqual([{ id: '11', name: 'Demo', created: 'c11', modified: 'm11' }, { id: '12', name: 'Demo', created: 'c12', modified: 'm12' }]);
    expect((await call('list_projects', { refresh: true })).total).toBe(5);
  }, 30_000);

  it('opens a project and waits until it has loaded', async () => {
    expect(await call('open_project', { id: '12' })).toMatchObject({ project: { id: '12' }, screens: ['Screen1'], problems: [] });
    await expect(call('open_project', { id: '13' })).rejects.toThrow(/did not finish opening/);
    await expect(call('open_project', { id: '99' })).rejects.toThrow(/no project with id 99/);
    await expect(call('open_project', { id: '"]' })).rejects.toThrow(/only digits/);
  }, 30_000);

  it('downloads projects without damaging or silently replacing files', async () => {
    const saved = await call('download_project', { id: '11' });
    expect(saved.file).toBe(path.join(dir, 'backups', 'Demo_11.aia'));
    expect((await call('download_project', { id: '11' })).file).toBe(saved.file);
    expect(await fs.readdir(path.join(dir, 'backups'))).toEqual(['Demo_11.aia']);
    expect(new Uint8Array(await fs.readFile(saved.file))).toEqual(aia);
    const file = path.join(dir, 'mine.aia');
    await fs.writeFile(file, 'old');
    await expect(call('download_project', { id: '11', file })).rejects.toThrow(/overwritten/);
    await expect(call('download_project', { id: '14', file, confirm: true })).rejects.toThrow(/HTTP 500/);
    expect(await fs.readFile(file, 'utf8')).toBe('old');
    expect((await call('download_project', { id: '11', file, confirm: true })).backup).toMatch(/^mine\./);
  }, 30_000);

  const demo = 'project:11';
  const label = (name: string) => ({ file: demo, operations: [{ op: 'add', type: 'Label', name }] });

  it('edits a project in the account and reports what App Inventor says', async () => {
    const before = projects.get(11)!.data;
    expect(await call('edit_components', label('Hello'))).toMatchObject({ added: ['Hello'], problems: [] });
    expect((await call('inspect_project', { file: demo })).screens[0].children).toEqual([{ name: 'Hello', type: 'Label' }]);
    expect(projects.get(12)!.data).toBe(aia);
    const { backups } = await call('list_backups', { file: demo });
    expect(new Uint8Array(await fs.readFile(path.join(dir, 'projects', '.appinventor-backups', backups[0])))).toEqual(before);

    expect((await call('restore_backup', { file: demo, confirm: true })).restored).toBe(backups[0]);
    expect((await call('inspect_project', { file: demo })).screens[0].children).toBeUndefined();

    const { problems } = await call('add_screen', { file: demo, name: 'Second' });
    expect(problems).toEqual([
      { level: 'warning', screen: 'Second', message: 'text: loose', blockId: 'a' },
      { level: 'error', screen: 'Second', message: 'text: bad value', blockId: 'b' },
      { level: 'error', screen: 'Second', message: 'odd: App Inventor does not recognise this block.', blockId: 'd' },
    ]);
    await expect(call('restore_backup', { file: demo })).rejects.toThrow(/would be deleted: .*Second\.scm/);
    await call('restore_backup', { file: demo, confirm: true });
    expect((await call('list_backups', { file: demo })).backups).toHaveLength(1);
    expect((await call('inspect_project', { file: demo })).screens).toHaveLength(1);
  }, 60_000);

  it('keeps the opened project in front', async () => {
    await call('open_project', { id: '11' });
    const b = await cdp();
    const tab = b.contexts()[0]!.pages().find((p) => p.url().startsWith('http://127'))!;
    await tab.waitForTimeout(1000); // Long enough for the page to open its last project by itself.
    expect(await tab.evaluate(() => (globalThis as any).Blockly.common.getMainWorkspace().formName)).toBe('11_Screen1');
    await b.close();
  }, 30_000);

  it('does not overwrite changes made elsewhere at the same time', async () => {
    const other = Project.parse(projects.get(11)!.data);
    other.setAsset('new.txt', new Uint8Array([1]));
    const { backups } = await call('list_backups', { file: demo });
    let downloads = 0;
    onDownload = () => { if (++downloads === 2) projects.get(11)!.data = other.toBytes(); };
    await expect(call('edit_components', label('Late'))).rejects.toThrow(/changed by someone else/);
    onDownload = undefined;
    expect((await call('list_backups', { file: demo })).backups).toEqual(backups);
    expect(Project.parse(projects.get(11)!.data).changesSince(other)).toEqual({ changed: new Map(), removed: [] });
  }, 30_000);

  it('puts the old files back when an upload fails halfway', async () => {
    await call('edit_components', label('Old'));
    await call('edit_blocks', { file: demo, operations: [{ op: 'add', blocks: [{ event: 'Screen1.Initialize', do: [{ set: 'Old.Text', to: 'x' }] }] }] });
    const before = Project.parse(projects.get(11)!.data);
    rejectUpload = 'Screen1.bky';
    await expect(call('edit_components', { file: demo, operations: [{ op: 'rename', name: 'Old', newName: 'New' }] })).rejects.toThrow(/FILE_TOO_LARGE.*previous state was put back/);
    expect(Project.parse(projects.get(11)!.data).changesSince(before)).toEqual({ changed: new Map(), removed: [] });
  }, 60_000);

  it('waits while the user is typing', async () => {
    const b = await cdp();
    const typing = b.contexts()[0]!.pages().find((p) => p.url().startsWith('http://127'))!;
    await call('list_projects');
    let last = 0;
    const work = (async () => { for (let i = 0; i < 8; i++) { await typing.locator('#typing').press('a'); last = Date.now(); await typing.waitForTimeout(100); } })();
    await typing.waitForTimeout(150);
    await call('inspect_project', { file: demo });
    expect(Date.now() - last).toBeGreaterThanOrEqual(250);
    await work;
    await b.close();
  }, 30_000);

  it('uploads a file as a new project only', async () => {
    const file = path.join(dir, 'Fresh.aia');
    await call('create_project', { file });
    await expect(call('upload_project', { file, name: 'demo' })).rejects.toThrow(/already has a project/);
    await expect(call('upload_project', { file, name: '../x' })).rejects.toThrow();
    expect(await call('upload_project', { file })).toMatchObject({ project: { id: '77', name: 'Fresh' }, problems: [] });
  }, 30_000);

  describe('in the open editor', () => {
    const file = 'project:15';
    const inPage = async <T>(run: () => T) => { const b = await cdp(); const r = await b.contexts()[0]!.pages()[0]!.evaluate(run); await b.close(); return r as T; };
    const names = async () => { const walk = (c: any): any => [c.$Name, ...(c.$Components ?? []).filter((x: any) => x.$Type !== 'Clock').map(walk), ...(c.$Components ?? []).filter((x: any) => x.$Type === 'Clock').map(walk)]; return walk(Project.parse(projects.get(15)!.data).design('Screen1').Properties); };
    const events = async () => (await call('read_blocks', { file, screen: 'Screen1' })).blocks.map((b: any) => b.event);

    it('changes components and blocks without reloading', async () => {
      await call('open_project', { id: '15' });
      const load = await inPage(() => (globalThis as any).loads);
      await call('edit_components', { file, operations: [
        { op: 'add', type: 'Button', name: 'A' }, { op: 'add', type: 'HorizontalArrangement', name: 'Row' }, { op: 'add', type: 'Button', name: 'B', parent: 'Row' },
        { op: 'add', type: 'Label', name: 'C', parent: 'Row', properties: { Text: '' } }, { op: 'add', type: 'Label', name: 'D' }, { op: 'add', type: 'Clock', name: 'Timer' }] });
      expect(await names()).toEqual(['Screen1', ['A'], ['Row', ['B'], ['C']], ['D'], ['Timer']]);
      await call('edit_blocks', { file, operations: [{ op: 'add', blocks: [{ event: 'A.Click', do: [{ set: 'D.Text', to: 'a' }] }, { event: 'B.Click', do: [{ set: 'C.Text', to: 'b' }] }] }] });
      expect(await events()).toEqual(['A.Click', 'B.Click']);
      // Replacing components must keep their blocks. The position of hidden components does not matter.
      await call('edit_components', { file, operations: [{ op: 'set', name: 'A', properties: { Text: 'x' } }, { op: 'set', name: 'Row', properties: { Width: 'fill' } }, { op: 'add', type: 'Label', name: 'First', index: 0 }] });
      expect(await names()).toEqual(['Screen1', ['First'], ['A'], ['Row', ['B'], ['C']], ['D'], ['Timer']]);
      expect((await events()).sort()).toEqual(['A.Click', 'B.Click']);
      expect(await inPage(() => (globalThis as any).loads)).toBe(load);
      expect(await inPage(() => document.getElementById('appinventor-mcp-pointer'))).toBeNull();
    }, 60_000);

    it('puts everything right by uploading when the editor does not cooperate', async () => {
      const load = await inPage(() => { (globalThis as any).refusePaste = 'A'; return (globalThis as any).loads; });
      await call('edit_components', { file, operations: [{ op: 'set', name: 'A', properties: { Text: 'y' } }] });
      expect(await inPage(() => (globalThis as any).loads)).not.toBe(load);
      expect(await names()).toEqual(['Screen1', ['First'], ['A'], ['Row', ['B'], ['C']], ['D'], ['Timer']]);
      expect((await events()).sort()).toEqual(['A.Click', 'B.Click']); // The editor had saved without A's blocks.
    }, 60_000);

    it('does not edit on an outdated page', async () => {
      const load = await inPage(() => { (globalThis as any).staleBlocks(); return (globalThis as any).loads; });
      await call('edit_components', { file, operations: [{ op: 'set', name: 'D', properties: { Text: 'z' } }] });
      expect(await inPage(() => (globalThis as any).loads)).not.toBe(load);
      expect((await events()).sort()).toEqual(['A.Click', 'B.Click']);
    }, 60_000);
  });

  it('renews an expired session by itself, and asks the user only if that fails', async () => {
    const idle = () => { expired = true; (browser as any).lastContact = 0; };
    idle();
    expect((await call('inspect_project', { file: 'project:11' })).name).toBe('Demo');
    expect(expired).toBe(false);
    idle();
    signedIn = false;
    await expect(call('inspect_project', { file: 'project:11' })).rejects.toThrow(/not signed in.*by hand/);
    signedIn = true;
    const b = await cdp();
    await b.contexts()[0]!.pages()[0]!.goto(`http://127.0.0.1:${(site.address() as AddressInfo).port}/?autoload=false`);
    await b.close();
    expect((await call('inspect_project', { file: 'project:11' })).name).toBe('Demo');
  }, 60_000);

  it('replaces a procedure in the open editor without losing the blocks that call it', async () => {
    const file = 'project:15';
    const loads = async () => { const b = await cdp(); try { return await b.contexts()[0]!.pages()[0]!.evaluate('loads'); } finally { await b.close(); } };
    const { ids } = await call('edit_blocks', { file, operations: [{ op: 'add', blocks: [{ procedure: 'again', do: [] }, { event: 'Screen1.BackPressed', do: [{ callProcedure: 'again' }] }] }] });
    const before = await loads();
    await call('edit_blocks', { file, operations: [{ op: 'replace', id: ids[0], block: { procedure: 'again', do: [{ set: 'Screen1.Title', to: 'x' }] } }] });
    expect(JSON.stringify((await call('read_blocks', { file })).blocks)).toMatch(/"callProcedure":"again"/);
    expect(await loads()).toBe(before);
  }, 60_000);

  it('connects the AI Companion in its own window', async () => {
    const inPage = async (text: string) => {
      const b = await cdp();
      try { return await b.contexts()[0]!.pages()[0]!.evaluate(text); } finally { await b.close(); }
    };
    const entered: string[] = [];
    const enter = (effect: string) => async (code: string) => { entered.push(code); await inPage(effect); };
    const good = enter('ReplState.state = 4; setTimeout(() => { ReplState.state = 2; }, 300); 0');
    expect((await browser.connectCompanion('11', good)).code).toBe('abcdef');
    expect((await browser.connectCompanion('11', good)).code).toBe('abcdef'); // While it is connected.
    expect(await inPage('ReplState.state')).toBe(2);
    await expect(browser.connectCompanion('11', enter("ReplState.version = '2.10'; 0"))).rejects.toThrow(/does not accept version 2\.10/);
    await expect(browser.connectCompanion('11', enter('ReplState.state = 0; 0'))).rejects.toThrow(/ended the connection/);
    await expect(browser.connectCompanion('11', enter('0'))).rejects.toThrow(/did not connect in time/);
    expect(await inPage('ReplState.state')).toBe(0); // No code is left on the page.
    expect(entered).toHaveLength(5);
    expect(await call('connect_companion', { id: '11', byHand: true })).toMatchObject({ code: 'abcdef', next: expect.stringMatching(/phone/) });
    expect(await inPage('ReplState.state')).toBe(1);
  }, 60_000);

  it('leaves the QR code on the screen if there is no emulator', async () => {
    const state = async () => { const b = await cdp(); try { return await b.contexts()[0]!.pages()[0]!.evaluate('ReplState.state'); } finally { await b.close(); } };
    const shown = { connected: false, code: 'abcdef', emulator: expect.stringMatching(/emulator/), next: expect.stringMatching(/No emulator was found.*QR code.*stop/) };
    adb = () => Buffer.from('List of devices attached\nR58N123 unauthorized\n');
    expect(await call('connect_companion', { id: '11' })).toMatchObject(shown);
    expect(await state()).toBe(1);
    adb = () => { throw new NoEmulator(); }; // As if adb is not installed.
    expect(await call('connect_companion', { id: '11' })).toMatchObject(shown);
    // An emulator that is still starting is worth waiting for.
    adb = () => Buffer.from('List of devices attached\nemulator-5554 offline\n');
    await expect(call('connect_companion', { id: '11' })).rejects.toThrow(/not ready yet/);
    adb = () => Buffer.from('');
  }, 60_000);

  it('deletes exactly the chosen screen and asset', async () => {
    const source = path.join(dir, 'a_rather_long_file_name.txt');
    await fs.writeFile(source, 'x');
    await call('add_asset', { file: demo, source, name: 'keep.txt' });
    await call('add_asset', { file: demo, source });
    await call('add_screen', { file: demo, name: 'Keep' });
    await call('add_screen', { file: demo, name: 'Gone' });
    deletions.length = 0;
    await expect(call('delete_screen', { file: demo, name: 'Gone' })).rejects.toThrow(/Nothing was changed/);
    expect(deletions).toEqual([]);
    expect((await call('delete_screen', { file: demo, name: 'Gone', confirm: true })).screens).toEqual(['Screen1', 'Keep']);
    await call('delete_asset', { file: demo, name: 'a_rather_long_file_name.txt', confirm: true });
    expect(deletions).toEqual(['id=11&screen=Gone&checkpoint=false', 'id=11&asset=a_rather_long_file_name.txt']);
    const left = Project.parse(projects.get(11)!.data);
    expect(left.screens()).toEqual(['Screen1', 'Keep']);
    expect(left.assets().map((a) => a.name)).toContain('keep.txt');
    expect(left.assets().map((a) => a.name)).not.toContain('a_rather_long_file_name.txt');

    ignoreDeletes = true;
    await expect(call('delete_asset', { file: demo, name: 'keep.txt', confirm: true })).rejects.toThrow(/Not deleted: assets\/keep\.txt/);
    ignoreDeletes = false;
  }, 90_000);

  it('builds, retrying only the random server failure', async () => {
    builds.push({ ok: false, log: '[RunD8] ERROR: d8 failed.' }, { ok: true });
    const done = await call('build_project', { id: '11' });
    expect(path.dirname(done.file)).toBe(path.join(dir, 'builds', 'Demo_11'));
    expect(await fs.readFile(done.file, 'utf8')).toBe('PK build');
    expect(builds).toHaveLength(0);

    builds.push({ ok: false, log: 'INFO: fine\nERROR: bad icon' }, { ok: true });
    await expect(call('build_project', { id: '11' })).rejects.toThrow(/"message":"ERROR: bad icon"/);
    expect(builds).toHaveLength(1);
    builds.length = 0;

    builds.push(...Array.from({ length: 4 }, () => ({ ok: false, log: 'ERROR: d8 failed.' })));
    await expect(call('build_project', { id: '11' })).rejects.toThrow(/d8 failed/);
    expect(builds).toHaveLength(1);
    builds.length = 0;

    const file = path.join(dir, 'out.aab');
    await fs.writeFile(file, 'old');
    await expect(call('build_project', { id: '11', format: 'aab', file })).rejects.toThrow(/overwritten/);
    await expect(call('build_project', { id: '11', format: 'apk', file, confirm: true })).rejects.toThrow(/ending in \.apk/);
    expect(await call('build_project', { id: '11', format: 'aab', file, confirm: true })).toMatchObject({ status: 'done', file });
  }, 90_000);

  it('continues a long build instead of starting another', async () => {
    builds.push({ ok: true, delay: 2500 }, { ok: false, log: 'a second build was started' });
    expect(await browser.buildProject('11', 'apk', 500)).toEqual({ status: 'building', progress: '40%' });
    expect(await browser.buildProject('11', 'apk', 10_000)).toMatchObject({ status: 'done' });
    expect(builds).toHaveLength(1);
    builds.length = 0;
  }, 30_000);

  it('does not build a project with errors', async () => {
    await call('add_screen', { file: 'project:12', name: 'Second' });
    await expect(call('build_project', { id: '12' })).rejects.toThrow(/Fix them first/);
  }, 30_000);
});
