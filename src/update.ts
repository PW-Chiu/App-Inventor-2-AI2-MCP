// Looks for a newer release once a day. A copy cloned with git (Claude Code, Codex) updates itself and
// uses the new version from the next start; an installed .mcpb (Claude desktop app) can only say so.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'PW-Chiu/App-Inventor-2-AI2-MCP';
export const DOWNLOAD = `https://github.com/${REPO}/releases/latest/download/app-inventor-2-mcp.mcpb`;
const DAY = 24 * 60 * 60 * 1000;
/** A lock older than this was left by a process that died. */
const STALE_LOCK = 15 * 60 * 1000;

export type Kind = 'git' | 'package';
interface Saved { checked: number; latest: string }
export interface UpdateStatus {
  current: string;
  kind: Kind;
  latest?: string;
  /** The version that was installed and is used from the next start. */
  installed?: string;
  error?: string;
  disabled?: boolean;
}

/** Everything the updater touches, so that tests can replace it. */
export interface UpdateDeps {
  current: string;
  /** Folder with package.json of the running copy. */
  root: string;
  dataDir: string;
  disabled: boolean;
  now(): number;
  latest(): Promise<string>;
  run(command: string, args: string[], cwd: string): Promise<string>;
  exists(file: string): Promise<boolean>;
}

/** -1, 0 or 1. Only digits count, so "v1.2.0" and "1.2" compare as equal. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.replace(/^v/, '').split('.').map((x) => Number.parseInt(x, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e)).split('\n')[0]!.slice(0, 300);

function defaults(current: string): UpdateDeps {
  return {
    current,
    root: fileURLToPath(new URL('..', import.meta.url)),
    dataDir: path.join(os.homedir(), '.appinventor-mcp'),
    disabled: /^(0|off|false|no)$/i.test(process.env.APPINVENTOR_MCP_UPDATE ?? ''),
    now: () => Date.now(),
    latest: async () => {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
        headers: { accept: 'application/vnd.github+json', 'user-agent': 'app-inventor-2-mcp' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
      const tag = (await res.json() as { tag_name?: unknown }).tag_name;
      if (typeof tag !== 'string') throw new Error('GitHub sent no version.');
      return tag.replace(/^v/, '');
    },
    run: (command, args, cwd) => new Promise((resolve, reject) => {
      // npm is a .cmd file on Windows, which only cmd.exe runs. The arguments are fixed, never from input.
      const [file, list] = process.platform === 'win32' && command === 'npm' ? ['cmd.exe', ['/d', '/c', 'npm', ...args]] : [command, args];
      execFile(file, list, { cwd, timeout: 10 * 60 * 1000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
        (error, stdout, stderr) => error ? reject(new Error(`${command} ${args.join(' ')}: ${String(stderr || error.message).trim()}`)) : resolve(String(stdout)));
    }),
    exists: (file) => fs.access(file).then(() => true, () => false),
  };
}

export class Updater {
  private readonly d: UpdateDeps;
  private kind?: Kind;
  private latest?: string;
  private installed?: string;
  private error?: string;
  private told = false;
  private running?: Promise<void>;

  constructor(current: string, deps: Partial<UpdateDeps> = {}) {
    this.d = { ...defaults(current), ...deps };
  }

  private get stateFile() { return path.join(this.d.dataDir, 'update.json'); }

  private async getKind(): Promise<Kind> {
    return this.kind ??= await this.d.exists(path.join(this.d.root, '.git')) ? 'git' : 'package';
  }

  /** The newest release, asked from GitHub at most once a day. */
  private async newest(): Promise<string> {
    const saved = await fs.readFile(this.stateFile, 'utf8').then((t) => JSON.parse(t) as Saved, () => undefined);
    if (saved && typeof saved.latest === 'string' && this.d.now() - saved.checked < DAY) return saved.latest;
    const latest = await this.d.latest();
    await fs.mkdir(this.d.dataDir, { recursive: true });
    await fs.writeFile(this.stateFile, JSON.stringify({ checked: this.d.now(), latest } satisfies Saved));
    return latest;
  }

  /** Checks once per process, and installs the new version into a git copy. Never throws. */
  check(): Promise<void> {
    return this.running ??= this.checkNow();
  }

  private async checkNow(): Promise<void> {
    if (this.d.disabled) return;
    try {
      this.latest = await this.newest();
      if (compareVersions(this.latest, this.d.current) > 0 && await this.getKind() === 'git') await this.install(this.latest);
    } catch (e) {
      this.error = message(e);
    }
  }

  /** Moves the copy forward to the release, so that the next start uses it. Local changes are never overwritten. */
  private async install(version: string): Promise<void> {
    const lock = path.join(this.d.dataDir, 'update.lock');
    const take = () => fs.writeFile(lock, String(process.pid), { flag: 'wx' }).then(() => true, () => false);
    if (!await take()) {
      const stale = await fs.stat(lock).then((s) => this.d.now() - s.mtimeMs >= STALE_LOCK, () => true);
      // Otherwise another copy of the server is updating right now.
      if (!stale) return;
      await fs.rm(lock, { force: true });
      if (!await take()) return;
    }
    try {
      const { root } = this.d;
      const git = (...args: string[]) => this.d.run('git', args, root);
      if ((await git('status', '--porcelain', '--untracked-files=no')).trim()) {
        throw new Error('This copy has local changes, so it was not updated. Update it with git yourself.');
      }
      await git('fetch', '--quiet', '--tags', 'origin');
      await git('merge', '--ff-only', '--quiet', `v${version}`);
      await this.d.run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], root);
      await this.d.run('npm', ['run', 'build', '--silent'], root);
      this.installed = version;
    } finally {
      await fs.rm(lock, { force: true });
    }
  }

  async status(): Promise<UpdateStatus> {
    await this.check();
    return {
      current: this.d.current, kind: await this.getKind(),
      ...this.latest && { latest: this.latest },
      ...this.installed && { installed: this.installed },
      ...this.error && { error: this.error },
      ...this.d.disabled && { disabled: true },
    };
  }

  /** What the user should hear about updates, once per process, or nothing. Does not wait for the check. */
  notice(): string | undefined {
    if (this.told) return undefined;
    const text = this.installed
      ? `This server was updated from ${this.d.current} to ${this.installed}. Tell the user that the new version works after they restart this AI app.`
      : this.latest && compareVersions(this.latest, this.d.current) > 0 && this.kind === 'package'
        ? `Version ${this.latest} of this server is out; this is ${this.d.current}. Tell the user they can download it from ${DOWNLOAD} and drag it onto Settings > Extensions in the Claude desktop app.`
        : undefined;
    if (text) this.told = true;
    return text;
  }
}
