// Connects to the App Inventor website in a dedicated Chrome.
//
// Chrome runs with its own profile, separate from the user's everyday browser.
// The user signs in there by hand; this code never sees the password. We attach
// only while a tool runs and never on a sign-in page, so the window behaves
// like a normal browser the rest of the time.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Dialog, type Page } from 'playwright-core';
import { checkIdentifier } from './design.js';
import { serializeWorkspace } from './blocks.js';
import * as live from './live.js';
import { designRoot, designSteps, plainDesign, sameBlocks, sameDesign, wantedBlocks } from './live.js';
import { Project, exists, type Problem } from './project.js';

const DEFAULT_URL = 'https://ai2.appinventor.mit.edu/';

export interface BrowserOptions {
  url?: string;
  dataDir?: string;
  chromePath?: string;
  extraArgs?: string[];
  /** How long to wait for the site to load, in milliseconds. */
  timeout?: number;
  /** How long after the user's last input App Inventor has certainly saved it, in milliseconds. */
  settle?: number;
}
export interface RemoteProject { id: string; name: string; created: string; modified: string }
export type BuildResult = { status: 'done'; project: RemoteProject; data: Uint8Array } | { status: 'building'; progress: string } | { status: 'failed'; message: string; problems?: Problem[] };
interface Target { id: string; type: string; url: string; title: string }
interface Session { port: number; endpoint: string }

export class SignInRequired extends Error {
  constructor() {
    super('The user is not signed in to App Inventor yet. Ask them to sign in by hand in the Chrome window that this tool opened, then try again. Never ask for their password.');
  }
}

export async function findChrome(): Promise<string> {
  const env = process.env;
  const candidates = process.platform === 'win32'
    ? [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter((d) => d !== undefined).map((d) => path.join(d, 'Google/Chrome/Application/chrome.exe'))
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome')]
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  for (const c of candidates) if (await exists(c)) return c;
  throw new Error('Google Chrome was not found. Install it, or set the CHROME_PATH environment variable.');
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer().once('error', reject).listen(0, '127.0.0.1', () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

const parseUrl = (url: string) => (URL.canParse(url) ? new URL(url) : undefined);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs in the page. The screen menu shows the current screen. The buttons after it are "Add Screen" and "Remove Screen". */
const toolbar = ([screen, offset]: readonly [string, number]) => {
  const buttons = [...document.querySelectorAll<HTMLElement>('.ode-TextButton')].filter((e) => e.offsetParent);
  const at = buttons.findIndex((e) => e.innerText.trim().replace(/\s*\u25BE$/, '') === screen && e.innerText.includes('\u25BE'));
  const hit = at < 0 ? undefined : buttons[at + offset];
  return hit && !/-disabled/.test(hit.className) ? hit : undefined;
};

export class AppInventorBrowser {
  /** When App Inventor last answered a tool. */
  private lastContact = 0;
  private readonly base: URL;
  readonly dataDir: string;
  private readonly timeout: number;
  private readonly settle: number;
  private queue: Promise<unknown> = Promise.resolve();
  /** Called before anything that needs the website or opens Chrome. Throws to refuse. */
  allow: () => void = () => undefined;

  constructor(private readonly options: BrowserOptions = {}) {
    this.base = new URL(options.url ?? process.env.APPINVENTOR_URL ?? DEFAULT_URL);
    this.dataDir = options.dataDir ?? path.join(os.homedir(), '.appinventor-mcp');
    this.timeout = options.timeout ?? 45_000;
    this.settle = options.settle ?? 8_000; // App Inventor saves 5 seconds after the last change.
  }

  /** Opens Chrome if needed and reports whether the user is signed in. */
  connect(): Promise<{ signedIn: boolean }> {
    return this.exclusive(async () => {
      const session = await this.session() ?? await this.launch();
      let targets = await this.targets(session);
      if (!targets.some((t) => this.isApp(t.url) || this.isSignIn(t.url))) {
        const r = await fetch(`http://127.0.0.1:${session.port}/json/new?${encodeURIComponent(this.base.href)}`, { method: 'PUT' });
        if (!r.ok) throw new Error(`Chrome could not open a tab (HTTP ${r.status}).`);
      }
      // The site redirects a few times before it settles on the app or a sign-in page.
      let previous = '';
      for (let i = 0, stable = 0; stable < 3; i++) {
        if (i === 80) throw new Error('App Inventor did not load. Look at the Chrome window for a message.');
        await sleep(500);
        targets = await this.targets(session);
        const now = targets.filter((t) => this.isLoaded(t) || this.isSignIn(t.url)).map((t) => t.url).join('\n');
        stable = now && now === previous ? stable + 1 : 0;
        previous = now;
      }
      // Bring the window to the front, also when it is minimized, so that the user can watch or sign in.
      const shown = targets.find((t) => this.isLoaded(t)) ?? targets.find((t) => this.isSignIn(t.url));
      if (shown) await fetch(`http://127.0.0.1:${session.port}/json/activate/${shown.id}`);
      return { signedIn: targets.some((t) => this.isLoaded(t)) };
    });
  }

  /** Whether our Chrome runs and what it shows, without opening or attaching to anything. */
  async status(): Promise<{ chrome: 'closed' } | { chrome: 'open'; app: 'signedIn' | 'signIn' | 'notOpen' }> {
    const session = await this.session();
    if (!session) return { chrome: 'closed' };
    const targets = await this.targets(session);
    return { chrome: 'open', app: targets.some((t) => this.isLoaded(t)) ? 'signedIn' : targets.some((t) => this.isSignIn(t.url)) ? 'signIn' : 'notOpen' };
  }

  /** Throws if the website does not answer. */
  async reachable(): Promise<void> {
    const r = await fetch(this.base.href, { method: 'HEAD', signal: AbortSignal.timeout(10_000) });
    if (r.status >= 500) throw new Error(`The server answered with HTTP ${r.status}.`);
  }

  listProjects(refresh = false): Promise<RemoteProject[]> {
    return this.withPage(async (page) => {
      if (refresh) {
        await this.settled(page);
        await this.reload(page);
      }
      return this.readProjects(page);
    });
  }

  /** Opens a project in the editor and returns its screens and the problems App Inventor sees. */
  openProject(id: string): Promise<{ project: RemoteProject; screens: string[]; problems: Problem[] }> {
    return this.withPage(async (page) => {
      const project = await this.project(page, id);
      await this.settled(page);
      const screens = Project.parse(await this.download(page, project)).screens();
      return { project, screens, problems: await this.show(page, project, screens) };
    });
  }

  /** Downloads a project's source, exactly as "Export selected project" does. */
  downloadProject(id: string): Promise<{ project: RemoteProject; data: Uint8Array }> {
    return this.withPage(async (page) => {
      const project = await this.project(page, id);
      await this.settled(page);
      return { project, data: await this.download(page, project) };
    });
  }

  /** Adds an .aia file to the account as a new project. */
  uploadProject(name: string, data: Uint8Array): Promise<{ project: RemoteProject; problems: Problem[] }> {
    checkIdentifier(name, 'project');
    const screens = Project.parse(data).screens();
    return this.withPage(async (page) => {
      if ((await this.readProjects(page)).some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        throw new Error(`The account already has a project named "${name}". Choose another name.`);
      }
      await this.settled(page);
      const project = await this.importLive(page, name, data) ?? await (async () => {
        const id = /^\d+/.exec(await this.post(page, `project/${name}`, 'uploadProjectArchive', data))?.[0];
        if (!id) throw new Error('App Inventor accepted the upload but did not return a project id. Use list_projects with refresh: true to find it.');
        await this.reload(page);
        return this.project(page, id);
      })();
      return { project, problems: await this.show(page, project, screens) };
    });
  }

  /** Imports a project through the Project menu. Returns undefined if the import dialog does not open. */
  private async importLive(page: Page, name: string, data: Uint8Array): Promise<RemoteProject | undefined> {
    const dialog = page.locator('.ode-DialogBox', { has: page.locator('input[type=file][accept=".aia"]') }).last();
    try {
      await this.closeWelcome(page);
      await this.press(page, () => document.querySelector('[aria-label="Project menu"]'), undefined, 'the Project menu');
      // The next item with this text imports from the gallery of examples.
      await this.press(page, () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((e) => e.offsetParent && e.innerText.includes('(.aia)')), undefined, 'the import menu item');
      await dialog.locator('input[type=file]').setInputFiles({ name: `${name}.aia`, mimeType: 'application/octet-stream', buffer: Buffer.from(data) }, { timeout: 5_000 });
    } catch (e) {
      if (page.isClosed()) throw e;
      console.error(`Uploading instead of using the import dialog: ${(e as Error).message}`);
      return undefined; // The page is reloaded then, which also closes the menu or dialog.
    }
    await dialog.locator('button').last().evaluate((b) => (b as HTMLElement).click());
    const find = async () => (await this.readProjects(page)).find((p) => p.name === name);
    for (const end = Date.now() + Math.min(this.timeout, 20_000); Date.now() < end; await page.waitForTimeout(200)) {
      const hit = await find();
      if (hit) return hit;
    }
    // Never import again here: the first attempt may have worked.
    await this.reload(page);
    const hit = await find();
    if (!hit) throw new Error('App Inventor did not import the project. Look at the Chrome window for a message.');
    return hit;
  }

  /** Closes the welcome message, which covers the editor after each reload. It is the dialog with one button and "do not show again". */
  private closeWelcome(page: Page): Promise<void> {
    return page.evaluate(() => {
      for (const d of document.querySelectorAll('.ode-DialogBox')) {
        const buttons = d.querySelectorAll('button');
        if (d.getClientRects().length && buttons.length === 1 && d.querySelectorAll('input').length === 1 && d.querySelector('input[type=checkbox]')) buttons[0]!.click();
      }
    });
  }

  /**
   * Changes files of a project in the account, if possible in the open editor, and returns the problems
   * App Inventor sees. `change` gets the current state and returns the wanted one. `backUp` is called
   * just before the first upload, so that a rejected change does not replace an older backup.
   */
  editProject(id: string, change: (data: Uint8Array) => Promise<Project>, backUp: (data: Uint8Array) => Promise<void>): Promise<Problem[]> {
    return this.withPage(async (page) => {
      const project = await this.project(page, id);
      await this.settled(page);
      const data = await this.download(page, project);
      const before = Project.parse(data);
      const after = await change(data);
      const { changed, removed } = after.changesSince(before);
      const goneScreens = before.screens().filter((n) => !after.screens().includes(n));
      const goneAssets = removed.filter((f) => /^assets\/[^/]+$/.test(f)).map((f) => f.slice('assets/'.length));
      const stuck = removed.filter((f) => !/^assets\/[^/]+$/.test(f) && !goneScreens.some((n) => f.endsWith(`/${n}.scm`) || f.endsWith(`/${n}.bky`)));
      if (stuck.length) throw new Error(`These files can only be deleted by hand in the Chrome window: ${stuck.join(', ')}. Nothing was changed.`);
      // These names go into a URL that App Inventor does not decode.
      const odd = [...changed.keys()].filter((f) => !/^[\w.~!*()/-]+$/.test(f) || f.includes('..'));
      if (odd.length) throw new Error(`These files cannot be uploaded because of their names: ${odd.join(', ')}. Nothing was changed.`);

      // Asking the user for consent can take a while, and other windows may be open.
      await this.settled(page);
      const now = Project.parse(await this.download(page, project)).changesSince(before);
      if (now.changed.size || now.removed.length) throw new Error('The project was changed by someone else in the meantime. Nothing was changed. Read it again and retry.');
      if (!changed.size && !removed.length) return this.show(page, project, after.screens());
      await backUp(data);

      if (!removed.length) {
        if (await this.editLive(page, project, before, after, [...changed.keys()])) return this.show(page, project, after.screens());
        // A live change that was broken off may have altered other files too, such as the blocks of a replaced component.
        for (const [file, content] of after.changesSince(Project.parse(await this.download(page, project))).changed) changed.set(file, content);
      }

      const done: string[] = [];
      try {
        for (const [file, content] of changed) {
          done.push(file);
          await this.post(page, `file/${id}/${file}`, 'uploadFile', content);
        }
      } catch (e) {
        const failed: string[] = [];
        for (const file of done) {
          const old = before.content(file);
          if (old) await this.post(page, `file/${id}/${file}`, 'uploadFile', old).catch(() => failed.push(file));
          else failed.push(file);
        }
        throw new Error(`${(e as Error).message} ${failed.length ? `These files may be in a wrong state: ${failed.join(', ')}. Use restore_backup.` : 'The previous state was put back.'}`);
      }
      await this.reload(page);
      if (!removed.length) return this.show(page, project, after.screens());

      await this.show(page, project, [...after.screens(), ...goneScreens]);
      for (const name of goneScreens) await this.deleteScreen(page, id, name);
      for (const name of goneAssets) await this.deleteAsset(page, name);
      // Deleting works through buttons, so make sure that exactly the right files are gone. Contents may
      // differ: App Inventor clears properties that refer to a deleted asset.
      for (const end = Date.now() + this.timeout; ; await page.waitForTimeout(500)) {
        const current = Project.parse(await this.download(page, project));
        const { changed: differing, removed: left } = after.changesSince(current);
        const missing = [...differing.keys()].filter((f) => !current.content(f));
        if (!left.length && !missing.length) break;
        if (Date.now() > end) throw new Error(`App Inventor did not delete the right files. Not deleted: ${left.join(', ') || 'none'}. Missing: ${missing.join(', ') || 'none'}. Use restore_backup if needed.`);
      }
      return this.show(page, project, after.screens());
    });
  }

  /**
   * Connects the editor to the AI Companion app through the Connect menu. `enter` types the code into
   * the Companion. Without it, the code stays on the page for the user to type or scan.
   */
  connectCompanion(id: string, enter?: (code: string) => Promise<void>): Promise<{ code: string; problems: Problem[] }> {
    return this.withPage(async (page) => {
      const project = await this.project(page, id);
      await this.settled(page);
      const saved = Project.parse(await this.download(page, project));
      let problems = await this.show(page, project, saved.screens());
      if (!await this.isCurrent(page, project, saved)) {
        await this.reload(page);
        problems = await this.show(page, project, saved.screens());
      }
      await this.showScreen(page, id, 'Screen1'); // The Companion starts with the screen that is open.
      const start = async () => {
        await this.disconnectCompanion(page);
        await this.press(page, () => document.querySelector('[aria-label="Connect menu"]'), undefined, 'the Connect menu');
        // The texts are translated, but the AI Companion is always the first item.
        await this.press(page, () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((e) => e.offsetParent), undefined, 'AI Companion in the Connect menu');
        return page.waitForFunction(() => { const r = (globalThis as any).ReplState; return r?.state === 1 && r.replcode; }, undefined, { timeout: 10_000, polling: 100 })
          .then((h) => h.jsonValue() as Promise<string>, () => undefined);
      };
      try {
        let code = await start().catch(() => undefined);
        if (!code) {
          // The page sometimes claims that no project is open, or its menu does not open. Loading it again helps.
          await this.reload(page);
          problems = await this.show(page, project, saved.screens());
          await this.showScreen(page, id, 'Screen1');
          code = await start();
        }
        if (!code) throw new Error('App Inventor did not show a connection code. Look at the Chrome window for a message.');
        if (!/^[a-z]{6}$/.test(code)) throw new Error('App Inventor showed an unexpected connection code.');
        if (!enter) {
          // The user has to see the code, also if the window is minimized or behind others.
          const session = await this.session();
          const tab = session && (await this.targets(session)).find((t) => this.isLoaded(t));
          if (tab) await fetch(`http://127.0.0.1:${session.port}/json/activate/${tab.id}`).catch(() => undefined);
          return { code, problems };
        }
        await enter(code);
        for (const end = Date.now() + Math.min(this.timeout, 45_000); ; await page.waitForTimeout(300)) {
          const now = await page.evaluate(() => {
            const g = globalThis as any;
            const r = g.ReplState;
            return { state: r.state as number, outdated: r.state === 1 && r.version && !g.ACCEPTABLE_COMPANIONS?.includes(r.version) ? String(r.version) : undefined };
          });
          if (now.state === 2) return { code, problems };
          if (now.outdated) throw new Error(`App Inventor does not accept version ${now.outdated} of the AI Companion. Ask the user to update it, as App Inventor explains under Help > AI Companion Information.`);
          if (now.state === 0) throw new Error('App Inventor ended the connection. Look at the Chrome window for a message.');
          if (Date.now() > end) throw new Error('The AI Companion did not connect in time. Check that the emulator has internet access, then try again.');
        }
      } catch (e) {
        if (!page.isClosed()) await this.disconnectCompanion(page).catch(() => undefined);
        throw e;
      }
    });
  }

  /** Pictures of top-level blocks as SVG data addresses, drawn by App Inventor itself. */
  blockPictures(id: string, screen: string, ids: string[]): Promise<Map<string, string>> {
    return this.withPage(async (page) => {
      const project = await this.project(page, id);
      await this.settled(page);
      const saved = Project.parse(await this.download(page, project));
      await this.show(page, project, saved.screens());
      await this.showScreen(page, id, screen);
      await live.showView(page, 'blocks');
      const pictures = await page.evaluate(async (wanted) => {
        const g = globalThis as any;
        const workspace = g.Blockly.common.getMainWorkspace();
        const scale = workspace.scale;
        workspace.setScale(1);
        g.Blockly.common.getSelected?.()?.unselect();
        const result: [string, string][] = [];
        for (const id of wanted) {
          const block = workspace.getBlockById(id);
          if (!block) throw new Error(`The editor has no block "${id}".`);
          result.push([id, await new Promise<string>((resolve) => g.svgAsDataUri(block.getSvgRoot(), workspace.getMetrics(), {}, resolve))]);
        }
        workspace.setScale(scale);
        return result;
      }, ids);
      return new Map(pictures);
    });
  }

  /**
   * Starts the connected app again from Screen1, which is much faster than a new connection. Returns false
   * if that is not possible, for example because the app is on another screen.
   */
  restartInCompanion(id: string): Promise<boolean> {
    return this.withPage(async (page) => {
      await this.project(page, id);
      const sent = await page.evaluate((wanted) => {
        const g = globalThis as any;
        const form = g.ReplState?.state === 2 && g.ReplState.phoneState?.formJson;
        if (!form || JSON.parse(form).Properties?.$Name !== 'Screen1' || !new RegExp(`#${wanted}(\\D|$)`).test(location.hash)) return false;
        g.Blockly.ReplMgr.pollYail(g.Blockly.common.getMainWorkspace(), true);
        return true;
      }, id);
      if (!sent) return false;
      await page.waitForTimeout(1000);
      return page.waitForFunction(() => { const r = (globalThis as any).ReplState; return r.state === 2 && !r.phoneState.phoneQueue?.length && !r.phoneState.ioRunning; }, undefined, { timeout: 20_000, polling: 200 }).then(() => true, () => false);
    });
  }

  /** Ends a connection, or an attempt at one, in the way the page itself does. */
  private async disconnectCompanion(page: Page): Promise<void> {
    await page.evaluate(() => {
      const g = globalThis as any;
      if (!g.ReplState?.state) return;
      g.Blockly.ReplMgr.startRepl(true, false, false, false, false);
      g.BlocklyPanel_indicateDisconnect();
    });
  }

  /**
   * Builds a project on App Inventor's server. Builds can outlast the time a client waits for a tool,
   * so this returns "building" after `wait` milliseconds; calling it again continues waiting.
   */
  buildProject(id: string, format: 'apk' | 'aab', wait = 45_000): Promise<BuildResult> {
    return this.withPage(async (page) => {
      const project = await this.project(page, id);
      const key = `${id}.${format}`;
      // The page forgets this when it is reloaded, for example after an edit. Then the build is outdated anyway.
      let attempt = await page.evaluate((k) => { const b = (globalThis as any).appInventorMcpBuild; return b?.key === k ? b.attempt as number : 0; }, key);
      const begin = async () => {
        await this.press(page, () => document.querySelector('[aria-label="Build menu"]'), undefined, 'the Build menu');
        await this.press(page, (extension) => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((e) => e.offsetParent && e.innerText.includes(extension)), `.${format}`, `the .${format} menu item`);
        attempt++;
        await page.evaluate((b) => { (globalThis as any).appInventorMcpBuild = b; }, { key, attempt });
      };
      if (!attempt) {
        await this.settled(page);
        const saved = Project.parse(await this.download(page, project));
        let problems = await this.show(page, project, saved.screens());
        if (!await this.isCurrent(page, project, saved)) {
          await this.reload(page);
          problems = await this.show(page, project, saved.screens());
        }
        if (problems.some((p) => p.level === 'error')) return { status: 'failed', message: 'App Inventor reports errors. Fix them first.', problems };
        await begin();
      }
      const start = Date.now();
      let seen = start;
      for (;;) {
        const now = await page.evaluate(() => {
          const visible = (e: HTMLElement) => e.offsetParent !== null || e.getClientRects().length > 0;
          const dialog = [...document.querySelectorAll<HTMLElement>('.ode-DialogBox')].filter(visible).pop();
          const text = (dialog ?? document.querySelector<HTMLElement>('.ode-ErrorMessage, .ode-InfoMessage'))?.innerText.trim();
          return {
            dialog: !!dialog,
            done: !!dialog?.querySelector('a.download-button'),
            stopped: !!dialog && [...dialog.querySelectorAll('button')].some(visible),
            text,
          };
        });
        if (now.dialog) seen = Date.now();
        const lost = Date.now() - seen > Math.min(this.timeout, 20_000);
        if (now.done || now.stopped || lost) {
          await page.evaluate(() => {
            delete (globalThis as any).appInventorMcpBuild;
            for (const d of document.querySelectorAll('.ode-DialogBox')) [...d.querySelectorAll('button')].filter((b) => b.offsetParent).pop()?.click();
          });
        }
        if (now.stopped && !now.done && attempt < 3 && /\bd8 failed\b/.test(now.text ?? '')) {
          // MIT's servers fail at this step at random, after the project itself has compiled.
          await page.waitForTimeout(300);
          await begin();
          seen = Date.now();
          continue;
        }
        if (now.done) return { status: 'done', project, data: await this.downloadBuild(page, project, format) };
        if (now.stopped || lost) {
          // The log is long; the lines that matter are marked.
          const lines = (now.text ?? '').split('\n');
          const marked = lines.filter((l) => /\b(ERROR|WARN(ING)?|Exception|errored)\b/i.test(l));
          return { status: 'failed', message: (marked.length ? marked : lines).join('\n').slice(-3000) || 'App Inventor did not show a build result.' };
        }
        if (Date.now() - start > wait) return { status: 'building', progress: /\d+%/.exec(now.text ?? '')?.[0] ?? 'starting' };
        await page.waitForTimeout(500);
      }
    });
  }

  // --- page helpers

  private async project(page: Page, id: string): Promise<RemoteProject> {
    if (!/^\d+$/.test(id)) throw new Error('A project id contains only digits. Use list_projects to find it.');
    const hit = (await this.readProjects(page)).find((p) => p.id === id);
    if (!hit) throw new Error(`There is no project with id ${id}. Try list_projects with refresh: true.`);
    return hit;
  }

  /** App Inventor keeps the project list in the page even while the editor is showing. */
  private readProjects(page: Page): Promise<RemoteProject[]> {
    return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-exporturl]')].flatMap((row) => {
      const m = /^application\/octet-stream:(.+)\.aia:.*\/project-source\/(\d+)$/.exec(row.dataset.exporturl ?? '');
      const dates = [...row.querySelectorAll('.ode-ProjectListDate')].map((d) => d.textContent?.trim() ?? '');
      return m ? [{ id: m[2]!, name: m[1]!, created: dates[0] ?? '', modified: dates[1] ?? '' }] : [];
    }));
  }

  private fetchFile(page: Page, target: string): Promise<{ status: number; name?: string; body?: string }> {
    return page.evaluate(async (url) => {
      const r = await fetch(url, { credentials: 'same-origin', redirect: 'error', cache: 'no-store' });
      if (!r.ok) return { status: r.status };
      const name = r.headers.get('content-disposition') ?? '';
      const blob = await r.blob();
      return new Promise<{ status: number; name?: string; body?: string }>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('The download could not be read.'));
        reader.onload = () => resolve({ status: r.status, name, body: String(reader.result).split(',')[1] ?? '' });
        reader.readAsDataURL(blob);
      });
    }, `/ode/download/${target}`);
  }

  private async download(page: Page, project: RemoteProject): Promise<Uint8Array> {
    const { status, body } = await this.fetchFile(page, `project-source/${project.id}`);
    if (body === undefined) throw new Error(`App Inventor refused to export "${project.name}" (HTTP ${status}).`);
    return new Uint8Array(Buffer.from(body, 'base64'));
  }

  private async downloadBuild(page: Page, project: RemoteProject, format: string): Promise<Uint8Array> {
    const { status, name, body } = await this.fetchFile(page, `project-output/${project.id}/Android`);
    const data = new Uint8Array(Buffer.from(body ?? '', 'base64'));
    if (!name?.includes(`.${format}`) || data[0] !== 0x50 || data[1] !== 0x4b) throw new Error(`The build finished, but App Inventor did not return an .${format} file (HTTP ${status}).`);
    return data;
  }

  /** Waits for an element and presses it. App Inventor's own buttons ignore a plain click(), but need the mouse events around it. */
  private async press<A>(page: Page, find: (arg: A) => Element | null | undefined, arg: A, what: string): Promise<void> {
    const handle = await page.waitForFunction(find as any, arg as any, { timeout: Math.min(this.timeout, 10_000), polling: 100 }).catch((e: Error) => {
      if (e.name !== 'TimeoutError') throw e;
      throw new Error(`Could not find ${what} on the App Inventor page. The website may have changed.`);
    });
    await handle.evaluate((e) => {
      const fire = (type: string) => (e as HTMLElement).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
      fire('mouseover');
      fire('mousedown');
      fire('mouseup');
      if ((e as HTMLElement).matches('button, [role=menuitem]')) (e as HTMLElement).click();
    });
  }

  /** Runs `action`, agreeing to the one confirmation it raises. The user has already consented to the deletion. */
  private async confirming(page: Page, action: () => Promise<void>): Promise<void> {
    let asked = 0;
    const accept = (d: Dialog) => { void (asked++ === 0 && d.type() === 'confirm' ? d.accept() : d.dismiss()).catch(() => undefined); };
    page.on('dialog', accept);
    try {
      await action();
      for (const end = Date.now() + 5000; !asked && Date.now() < end;) await page.waitForTimeout(100);
    } finally {
      page.off('dialog', accept);
    }
    if (!asked) throw new Error('App Inventor did not ask to confirm the deletion. The website may have changed.');
  }

  /**
   * Makes a small change directly in the open editor, where the user can watch it, and waits until
   * App Inventor has saved it. Returns false if the files have to be uploaded instead.
   */
  private async editLive(page: Page, project: RemoteProject, before: Project, after: Project, files: string[]): Promise<boolean> {
    const text = (p: Project, file: string) => Buffer.from(p.content(file) ?? []).toString('utf8');
    const screens = new Map<string, { scm: string; bky: string }>();
    for (const file of files) {
      const m = /^(src\/.*\/(\w+))\.(scm|bky)$/.exec(file);
      if (!m || !before.screens().includes(m[2]!)) return false; // New screens, assets and extensions.
      screens.set(m[2]!, { scm: `${m[1]}.scm`, bky: `${m[1]}.bky` });
    }
    const types = after.catalog;
    const hidden = (type: string) => !!types.get(type)?.nonVisible;
    let defaults: live.Defaults = {};
    const design = (p: Project, file: string) => plainDesign(designRoot(text(p, file)), defaults);
    const right = (p: Project) => [...screens.values()].every((s) => sameDesign(design(p, s.scm), design(after, s.scm), hidden) && sameBlocks(text(p, s.bky), text(after, s.bky)));
    let touched = false;
    try {
      await this.show(page, project, before.screens());
      defaults = await live.readDefaults(page);
      for (const [name, s] of screens) {
        const form = `${project.id}_${name}`;
        if (designRoot(text(before, s.scm)).ActionBar !== designRoot(text(after, s.scm)).ActionBar) throw new Error('ActionBar cannot be changed this way.');
        const [old, wanted] = [design(before, s.scm), design(after, s.scm)];
        const steps = designSteps(old, wanted, hidden, defaults);
        if (!steps) throw new Error('The design cannot be changed this way.');
        await this.showScreen(page, project.id, name);
        // The page may show an older state, for example after a change in another window.
        if (!sameBlocks(await live.readBlocks(page, form), text(before, s.bky))) throw new Error('The page shows other blocks than those saved.');
        if (steps.length) {
          await live.showView(page, 'designer');
          if (!sameDesign(plainDesign(await live.readDesign(page), defaults), old, hidden)) throw new Error('The page shows another design than the one saved.');
          touched = true;
          await live.applyDesign(page, steps);
          if (!sameDesign(plainDesign(await live.readDesign(page), defaults), wanted, hidden)) throw new Error('The designer did not take over the change.');
        }
        // Replacing a component also removes its blocks, so look again.
        if (!sameBlocks(await live.readBlocks(page, form), text(after, s.bky))) {
          await live.showView(page, 'blocks');
          touched = true;
          await live.applyBlocks(page, form, wantedBlocks(text(before, s.bky), text(after, s.bky)));
          // Removing a procedure also removes its calls, even from blocks that should stay. Put those back.
          let now = await live.readBlocks(page, form);
          if (!sameBlocks(now, text(after, s.bky))) {
            await live.applyBlocks(page, form, wantedBlocks(now, text(after, s.bky)));
            now = await live.readBlocks(page, form);
          }
          if (!sameBlocks(now, text(after, s.bky))) throw new Error('The blocks editor did not take over the change.');
        }
      }
      await live.hidePointer(page);
      for (const end = Date.now() + this.settle + 7_000; ; await page.waitForTimeout(500)) {
        if (right(Project.parse(await this.download(page, project)))) return true;
        if (Date.now() > end) throw new Error('App Inventor did not save the change.');
      }
    } catch (e) {
      if (page.isClosed()) throw e;
      console.error(`Uploading instead of editing live: ${(e as Error).message}`);
      await live.hidePointer(page).catch(() => undefined);
      // Let App Inventor save what it has, or it would overwrite the upload.
      if (touched) await page.waitForTimeout(this.settle);
      return false;
    }
  }

  /** Whether the open editor shows the blocks that are saved. It does not after a change in another window. */
  private async isCurrent(page: Page, project: RemoteProject, saved: Project): Promise<boolean> {
    try {
      for (const name of saved.screens()) {
        if (!sameBlocks(await live.readBlocks(page, `${project.id}_${name}`), serializeWorkspace(saved.blocks(name)))) return false;
      }
      return true;
    } catch (e) {
      if (page.isClosed()) throw e;
      return false;
    }
  }

  private async showScreen(page: Page, id: string, name: string): Promise<void> {
    const current = await page.evaluate(() => (globalThis as any).Blockly.common.getMainWorkspace().formName.replace(/^\d+_/, '') as string);
    if (current !== name) {
      await this.press(page, toolbar, [current, 0] as const, 'the screen menu');
      await this.press(page, (n) => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((e) => e.offsetParent && e.innerText.trim() === n), name, `${name} in the screen menu`);
    }
    await page.waitForFunction((form) => (globalThis as any).Blockly.common.getMainWorkspace().formName === form, `${id}_${name}`, { timeout: this.timeout, polling: 100 });
  }

  private async deleteScreen(page: Page, id: string, name: string): Promise<void> {
    await this.showScreen(page, id, name);
    await this.press(page, toolbar, [name, 2] as const, 'the Remove Screen button');
    await page.waitForFunction(() => document.querySelector('.ode-DialogBox .destructive-action'), undefined, { timeout: 10_000, polling: 100 });
    // App Inventor wants the name typed in. It also offers to save a checkpoint project, but we have a backup.
    await page.evaluate((n) => {
      const dialog = document.querySelector('.ode-DialogBox .destructive-action')!.closest('.ode-DialogBox')!;
      const box = dialog.querySelector<HTMLInputElement>('input[type=checkbox]');
      if (box?.checked) box.click();
      const input = dialog.querySelector<HTMLInputElement>('input[type=text]')!;
      input.value = n;
      input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    }, name);
    await this.confirming(page, () => this.press(page, () => document.querySelector('.ode-DialogBox .destructive-action:not([disabled])'), undefined, 'the Delete button'));
  }

  private async deleteAsset(page: Page, name: string): Promise<void> {
    const label = name.length > 20 ? `${name.slice(0, 8)}...${name.slice(-9)}` : name; // As App Inventor shortens it.
    const count = await page.evaluate((l) => [...document.querySelectorAll<HTMLElement>('.ode-AssetTree .gwt-TreeItem')].filter((e) => e.innerText.trim() === l).length, label);
    if (count !== 1) throw new Error(`${name} cannot be told apart in App Inventor's media list. Ask the user to delete it in the Chrome window.`);
    await this.press(page, (l) => [...document.querySelectorAll<HTMLElement>('.ode-AssetTree .gwt-TreeItem')].find((e) => e.innerText.trim() === l)?.querySelector('span'), label, `${name} in the media list`);
    // The menu is "Preview", "Delete", "Download".
    await this.confirming(page, () => this.press(page, () => {
      const items = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].filter((e) => e.offsetParent);
      return items.length === 3 ? items[1] : undefined;
    }, undefined, 'the Delete menu item'));
    await page.waitForFunction((l) => ![...document.querySelectorAll<HTMLElement>('.ode-AssetTree .gwt-TreeItem')].some((e) => e.innerText.trim() === l), label, { timeout: this.timeout, polling: 100 });
  }

  /** Sends a file the way App Inventor's own upload dialogs do. Returns the info part of the answer. */
  private async post(page: Page, target: string, field: string, data: Uint8Array): Promise<string> {
    const { status, text } = await page.evaluate(async ([url, name, body]) => {
      const form = new FormData();
      form.append(name!, new Blob([Uint8Array.from(atob(body!), (c) => c.charCodeAt(0))]), 'file');
      const r = await fetch(url!, { method: 'POST', body: form, credentials: 'same-origin', redirect: 'error' });
      return { status: r.status, text: await r.text() };
    }, [`/ode/upload/${target}`, field, Buffer.from(data).toString('base64')]);
    const answer = /\[UPLOAD RESPONSE BEGIN\](\w+)#DELIM#\d+#DELIM#\d+#DELIM#(.*?)\[UPLOAD RESPONSE END\]/s.exec(text);
    if (status !== 200 || answer?.[1] !== 'SUCCESS') throw new Error(`App Inventor rejected the upload of ${target} (${answer?.[1] ?? `HTTP ${status}`}).`);
    return answer[2]!;
  }

  /** Milliseconds since the user's last input, or since the first call on a freshly loaded page. */
  private idle(page: Page): Promise<number> {
    return page.evaluate(() => {
      const w = globalThis as any;
      if (w.appInventorMcpLastInput === undefined) {
        w.appInventorMcpLastInput = Date.now();
        for (const t of ['pointerdown', 'pointerup', 'keydown', 'paste', 'drop']) addEventListener(t, (e) => { if (e.isTrusted) w.appInventorMcpLastInput = Date.now(); }, true);
      }
      return Date.now() - w.appInventorMcpLastInput;
    });
  }

  /**
   * Waits until pending changes in this window have been saved: the user's, and those App Inventor
   * makes by itself when it upgrades an old project. Otherwise they would overwrite our upload.
   */
  private async settled(page: Page): Promise<void> {
    for (let waited = 0; ;) {
      const idle = await this.idle(page);
      if (idle >= this.settle) return;
      if (waited > this.timeout) throw new Error('The user is working in the App Inventor window. Try again when they have finished.');
      await page.waitForTimeout(this.settle - idle);
      waited += this.settle - idle;
    }
  }

  /**
   * Loads the page again. This also makes it the window that App Inventor accepts changes from.
   * Without autoload=false, App Inventor would open the last project by itself and could cover the one we open.
   */
  private async reload(page: Page): Promise<void> {
    const url = new URL(page.url());
    url.searchParams.set('autoload', 'false');
    url.hash = '';
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await this.ready(page);
  }

  /** Shows a project, waits until all its screens have loaded, and collects App Inventor's own errors and warnings. */
  private async show(page: Page, project: RemoteProject, screens: string[]): Promise<Problem[]> {
    const prefix = `${project.id}_`;
    if (new URL(page.url()).searchParams.get('autoload') !== 'false') await this.reload(page);
    await page.evaluate(([p, id]) => {
      if ((globalThis as any).Blockly.common.getMainWorkspace()?.formName?.startsWith(p)) return;
      document.querySelector(`[data-exporturl$="/project-source/${id}"]`)?.querySelector<HTMLElement>('.ode-ProjectNameLabel')?.click();
    }, [prefix, project.id]);
    await page.waitForFunction(([p, names]) => {
      const B = (globalThis as any).Blockly;
      const all: any[] = B.Workspace.getAll();
      return B.common.getMainWorkspace()?.formName?.startsWith(p) && (names as string[]).every((n) => all.some((w) => w.formName === p + n && w.loadComplete));
    }, [prefix, screens] as const, { timeout: this.timeout, polling: 250 }).catch((e: Error) => {
      if (e.name !== 'TimeoutError') throw e;
      throw new Error(`"${project.name}" did not finish opening. Look at the Chrome window for a message from App Inventor.`);
    });
    await this.closeWelcome(page);
    await this.idle(page); // Starts the clock, so that the next call need not wait as long.
    return page.evaluate(([p, names]) => {
      const B = (globalThis as any).Blockly;
      const main = B.common.getMainWorkspace();
      const problems: { level: 'error' | 'warning'; screen: string; message: string; blockId?: string }[] = [];
      for (const screen of names as string[]) {
        const ws = B.Workspace.getAll().find((w: any) => w.formName === p + screen && w.loadComplete);
        if (ws.loadError) problems.push({ level: 'error', screen, message: 'App Inventor could not load the blocks of this screen.' });
        const handler = ws.getWarningHandler();
        const shown = handler.showWarningsToggle;
        try {
          B.common.setMainWorkspace(ws); // The checks look up variables in the main workspace.
          handler.determineDuplicateComponentEventHandlers();
          handler.showWarningsToggle = true; // Warning texts only exist while warnings are shown.
          handler.checkAllBlocksForWarningsAndErrors();
          for (const b of ws.getAllBlocks()) {
            const add = (level: 'error' | 'warning', text: unknown) => problems.push({ level, screen, message: `${b.type}: ${text || 'no details given'}`, blockId: b.id });
            if (b.isBad) add('error', 'App Inventor does not recognise this block.');
            else if (b.hasError) add('error', b.error?.getText?.());
            else if (b.hasWarning) add('warning', b.getIcon?.('warning')?.getText?.());
          }
        } finally {
          handler.showWarningsToggle = shown;
          if (!shown) handler.hideWarnings();
          B.common.setMainWorkspace(main);
        }
      }
      return problems;
    }, [prefix, screens] as const);
  }

  private async ready(page: Page): Promise<void> {
    try {
      await page.waitForFunction(() => !!(globalThis as any).Blockly?.common && !!document.querySelector('.ode-ProjectNameLabel, [data-exporturl]'), undefined, { timeout: this.timeout, polling: 250 });
    } catch (e) {
      if ((e as Error).name !== 'TimeoutError') throw e;
      if (!this.isApp(page.url())) throw new SignInRequired();
      // A new account has no projects to wait for.
      if (!await page.evaluate(() => !!(globalThis as any).Blockly?.common)) {
        throw new Error('App Inventor did not finish loading. Look at the Chrome window for a message.');
      }
    }
  }

  /**
   * App Inventor ends a session after about two hours without requests and then answers everything
   * with HTTP 412. Loading the page again starts a new one, usually without the user's help. This has
   * to happen before a tool begins, because a reload in the middle of a change would break it off.
   */
  private async renew(page: Page): Promise<void> {
    if (Date.now() - this.lastContact < 20 * 60_000) return;
    // This address offers no file, so any other answer only means that the session is still valid.
    const expired = () => page.evaluate(async () => (await fetch('/ode/download/', { credentials: 'same-origin', cache: 'no-store' })).status === 412);
    if (!await expired()) return;
    console.error('The App Inventor session has expired. Loading the page again.');
    const url = new URL(page.url());
    url.searchParams.set('autoload', 'false');
    url.hash = '';
    await page.goto(url.href, { waitUntil: 'domcontentloaded' }).catch(() => undefined); // Redirects can interrupt this.
    // Signing in again passes through other pages. If it stops at one of them, the user has to act.
    for (let waiting = 0; !this.isApp(page.url()); waiting++) {
      if (waiting === 20) throw new SignInRequired();
      await page.waitForTimeout(500);
    }
    await this.ready(page);
    if (await expired()) throw new SignInRequired();
  }

  /** Attaches to the App Inventor tab for the duration of `run`. */
  private withPage<T>(run: (page: Page) => Promise<T>): Promise<T> {
    return this.exclusive(async () => {
      const session = await this.session();
      if (!session) throw new Error('Chrome is not open. Call connect_app_inventor first.');
      const targets = await this.targets(session);
      // Attaching affects every tab, so stay away while any of them is a sign-in page.
      if (targets.some((t) => this.isSignIn(t.url))) throw new SignInRequired();
      if (!targets.some((t) => this.isLoaded(t))) throw new Error('App Inventor is not open in the Chrome window. Call connect_app_inventor first.');
      const browser = await chromium.connectOverCDP(session.endpoint);
      try {
        const page = browser.contexts().flatMap((c) => c.pages()).find((p) => this.isApp(p.url()));
        if (!page) throw new Error('The App Inventor tab was closed. Call connect_app_inventor again.');
        await this.ready(page);
        await this.renew(page);
        const result = await run(page);
        this.lastContact = Date.now();
        return result;
      } finally {
        await browser.close(); // Only detaches: Chrome was not started by Playwright.
      }
    });
  }

  private exclusive<T>(run: () => Promise<T>): Promise<T> {
    try { this.allow(); } catch (e) { return Promise.reject(e); }
    const result = this.queue.then(run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  // --- Chrome process

  private isAppHost(u: URL): boolean {
    if (u.origin === this.base.origin) return true;
    // ai2.appinventor.mit.edu redirects to ai2a, ai2b, ...
    const mit = /^ai2[a-z]?\.appinventor\.mit\.edu$/;
    return u.protocol === 'https:' && mit.test(this.base.hostname) && mit.test(u.hostname);
  }
  private isApp(url: string): boolean {
    const u = parseUrl(url);
    return !!u && this.isAppHost(u) && u.pathname === '/';
  }
  /** A tab shows its destination's address before loading it; only the title proves the app is there. */
  private isLoaded(t: Target): boolean {
    return this.isApp(t.url) && /app inventor/i.test(t.title);
  }
  private isSignIn(url: string): boolean {
    const u = parseUrl(url);
    return !!u && (/^(accounts\.google\.com|login\.appinventor\.mit\.edu)$/.test(u.hostname) || (this.isAppHost(u) && /^\/login(\/|$)/.test(u.pathname)));
  }

  private get sessionFile(): string { return path.join(this.dataDir, 'chrome-session.json'); }

  private async endpoint(port: number): Promise<string | undefined> {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) });
      return (await r.json() as { webSocketDebuggerUrl?: string }).webSocketDebuggerUrl;
    } catch {
      return undefined;
    }
  }

  /** The Chrome we started earlier, if it still runs. Its endpoint contains a unique id, so a reused port is not mistaken for it. */
  private async session(): Promise<Session | undefined> {
    try {
      const saved = JSON.parse(await fs.readFile(this.sessionFile, 'utf8')) as Session;
      return await this.endpoint(saved.port) === saved.endpoint ? saved : undefined;
    } catch {
      return undefined;
    }
  }

  private async targets(session: Session): Promise<Target[]> {
    const r = await fetch(`http://127.0.0.1:${session.port}/json/list`);
    return (await r.json() as Target[]).filter((t) => t.type === 'page');
  }

  private async launch(): Promise<Session> {
    const chrome = this.options.chromePath ?? process.env.CHROME_PATH ?? await findChrome();
    const profile = path.join(this.dataDir, 'chrome-profile');
    await fs.mkdir(profile, { recursive: true, mode: 0o700 });
    const port = await freePort();
    const child = spawn(chrome, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
      ...(this.options.extraArgs ?? []), this.base.href], { detached: true, stdio: 'ignore' });
    let failure: Error | undefined;
    child.once('error', (e) => { failure = e; });
    child.unref();
    for (let i = 0; i < 60; i++) {
      if (failure) throw new Error(`Chrome could not be started: ${failure.message}`);
      const endpoint = await this.endpoint(port);
      if (endpoint) {
        const session = { port, endpoint };
        await fs.writeFile(this.sessionFile, JSON.stringify(session), { mode: 0o600 });
        return session;
      }
      await sleep(250);
    }
    throw new Error('Chrome started but cannot be controlled. Close any Chrome window that uses the App Inventor profile, then try again.');
  }
}
