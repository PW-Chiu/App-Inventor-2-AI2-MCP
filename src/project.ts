// An App Inventor project held in memory, backed by an .aia file.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { unzipSync, zipSync } from 'fflate';
import { BLOCKS, BLOCKS_VERSION, Catalog, YA_VERSION } from './catalog.js';
import { emptyWorkspace, environment, languageVersion, parseWorkspace, serializeWorkspace, topBlocks, type Env } from './blocks.js';
import { checkIdentifier, newDesign, parseDesign, serializeDesign, walkComponents, type ScreenDesign } from './design.js';
import { walkXml, type Xml } from './xml.js';

const PROPERTIES = 'youngandroidproject/project.properties';
const EXTENSIONS = 'assets/external_comps/';
const BACKUP_DIR = '.appinventor-backups';

export interface Problem { level: 'error' | 'warning'; screen?: string; message: string; blockId?: string }

const exists = (file: string) => fs.access(file).then(() => true, () => false);
const encode = (s: string) => new TextEncoder().encode(s);
const decode = (b: Uint8Array) => new TextDecoder('utf-8').decode(b);

/** The full class names in an extension's component description, or nothing if it is damaged. */
function extensionTypes(descriptor: Uint8Array): string[] {
  try {
    return [JSON.parse(decode(descriptor))].flat().filter((c) => typeof c?.type === 'string' && typeof c.name === 'string').map((c) => c.type);
  } catch {
    return [];
  }
}

export function projectPath(file: string): string {
  if (path.extname(file).toLowerCase() !== '.aia') throw new Error(`Project files must end in .aia: ${file}`);
  if (!path.isAbsolute(file)) throw new Error(`Use an absolute path: ${file}`);
  return path.normalize(file);
}

export class Project {
  readonly catalog = new Catalog();
  private constructor(private readonly files: Map<string, Uint8Array>) {
    if (!files.has(PROPERTIES)) throw new Error('Not an App Inventor project: project.properties is missing.');
    this.readExtensions();
  }

  private readExtensions(): void {
    for (const [name, data] of this.files) {
      if (name.startsWith(EXTENSIONS) && /\/components?\.json$/.test(name)) {
        try { this.catalog.addExtension(JSON.parse(decode(data))); } catch { /* validate() reports unknown components */ }
      }
    }
  }

  static create(name: string, title = name): Project {
    checkIdentifier(name, 'project');
    const main = `appinventor.ai_user.${name}.Screen1`;
    // AI2 regenerates this file on import; only its presence and "lastopened" matter.
    const properties = [`main=${main}`, `name=${name}`, 'assets=../assets', 'source=../src', 'build=../build', 'versioncode=1', 'versionname=1.0',
      'useslocation=False', 'sizing=Responsive', 'showlistsasjson=True', 'actionbar=True', 'theme=AppTheme.Light.DarkActionBar',
      'defaultfilescope=App', 'lastopened=Screen1', ''].join('\n');
    const project = new Project(new Map([[PROPERTIES, encode(properties)]]));
    project.addScreen('Screen1', title, { AppName: name });
    return project;
  }

  static parse(data: Uint8Array): Project {
    let entries;
    try { entries = unzipSync(data); } catch (e) { throw new Error(`Not a valid .aia file: ${(e as Error).message}`); }
    return new Project(new Map(Object.entries(entries).filter(([name]) => !name.endsWith('/'))));
  }

  static async open(file: string): Promise<Project> {
    return Project.parse(await fs.readFile(projectPath(file)));
  }

  toBytes(): Uint8Array {
    return zipSync(Object.fromEntries(this.files), { level: 6 });
  }

  /** Files that differ from `before`. App Inventor maintains project.properties and .yail files itself. */
  changesSince(before: Project): { changed: Map<string, Uint8Array>; removed: string[] } {
    const own = (f: string) => f !== PROPERTIES && !f.endsWith('.yail');
    const same = (a: Uint8Array, b: Uint8Array | undefined) => !!b && Buffer.compare(a, b) === 0;
    return {
      changed: new Map([...this.files].filter(([f, d]) => own(f) && !same(d, before.files.get(f)))),
      removed: [...before.files.keys()].filter((f) => own(f) && !this.files.has(f)),
    };
  }

  property(key: string): string | undefined {
    const line = decode(this.files.get(PROPERTIES)!).split(/\r?\n/).find((l) => l.startsWith(`${key}=`));
    return line?.slice(key.length + 1);
  }

  content(file: string): Uint8Array | undefined { return this.files.get(file); }

  // --- screens

  private file(screen: string, extension: 'scm' | 'bky'): string {
    const hit = [...this.files.keys()].find((f) => f.startsWith('src/') && f.endsWith(`/${screen}.${extension}`));
    if (hit) return hit;
    if (extension === 'bky') return this.file(screen, 'scm').replace(/\.scm$/, '.bky');
    throw new Error(`There is no screen "${screen}". Screens: ${this.screens().join(', ')}.`);
  }

  screens(): string[] {
    return [...this.files.keys()].filter((f) => f.startsWith('src/') && f.endsWith('.scm')).map((f) => path.posix.basename(f, '.scm'))
      .sort((a, b) => Number(b === 'Screen1') - Number(a === 'Screen1') || a.localeCompare(b));
  }

  design(screen: string): ScreenDesign {
    return parseDesign(decode(this.files.get(this.file(screen, 'scm'))!));
  }
  setDesign(screen: string, design: ScreenDesign): void {
    this.replaceSource(this.file(screen, 'scm'), serializeDesign(design));
  }

  blocks(screen: string): Xml {
    const data = this.files.get(this.file(screen, 'bky'));
    return data ? parseWorkspace(decode(data)) : emptyWorkspace();
  }
  setBlocks(screen: string, workspace: Xml): void {
    this.replaceSource(this.file(screen, 'bky'), serializeWorkspace(workspace));
  }

  private replaceSource(file: string, content: string): void {
    this.files.set(file, encode(content));
    this.files.delete(file.replace(/\.(scm|bky)$/, '.yail')); // Generated code is now stale.
  }

  env(screen: string, workspace = this.blocks(screen)): Env {
    const components = new Map([...walkComponents(this.design(screen).Properties)].map(({ component: c }) => [c.$Name, c.$Type]));
    return environment(workspace, components, this.catalog);
  }

  addScreen(name: string, title = name, extra: Record<string, string> = {}): void {
    checkIdentifier(name, 'screen');
    if (this.screens().some((s) => s.toLowerCase() === name.toLowerCase())) throw new Error(`Screen "${name}" already exists.`);
    const main = this.property('main') ?? 'appinventor.ai_user.Project.Screen1';
    const dir = `src/${main.split('.').slice(0, -1).join('/')}`;
    const design = newDesign(name, this.catalog.get('Form')!.version, { Title: title, ...extra });
    this.files.set(`${dir}/${name}.scm`, encode(serializeDesign(design)));
    this.files.set(`${dir}/${name}.bky`, encode(serializeWorkspace(emptyWorkspace())));
  }

  removeScreen(name: string): void {
    if (name === 'Screen1') throw new Error('Screen1 cannot be deleted.');
    const scm = this.file(name, 'scm');
    for (const e of ['scm', 'bky', 'yail']) this.files.delete(scm.replace(/scm$/, e));
  }

  // --- assets

  assets(): { name: string; size: number }[] {
    return [...this.files].filter(([f]) => f.startsWith('assets/') && !f.startsWith(EXTENSIONS))
      .map(([f, d]) => ({ name: f.slice('assets/'.length), size: d.length }));
  }
  asset(name: string): Uint8Array | undefined { return this.files.get(`assets/${name}`); }
  setAsset(name: string, data: Uint8Array): void {
    if (!/^[A-Za-z0-9_.~!*()-]{1,100}$/.test(name) || /^\.+$/.test(name)) {
      throw new Error(`"${name}" is not a valid asset name: use English letters, digits, "-", "_" and ".", without spaces.`);
    }
    this.files.set(`assets/${name}`, data);
  }
  removeAsset(name: string): void {
    if (!this.assets().some((a) => a.name === name)) throw new Error(`There is no asset "${name}".`);
    this.files.delete(`assets/${name}`);
  }

  /** Everything the app reads at run time: media files and the files of extensions, named as in assets/. */
  runtimeFiles(): { name: string; data: Uint8Array }[] {
    return [...this.files].filter(([f]) => f.startsWith('assets/')).map(([f, data]) => ({ name: f.slice('assets/'.length), data }));
  }

  extensions(): string[] {
    return [...new Set([...this.files.keys()].filter((f) => f.startsWith(EXTENSIONS)).map((f) => f.slice(EXTENSIONS.length).split('/')[0]!))];
  }

  /** Each extension with the component types it adds and what their authors say they do. */
  extensionComponents(): { extension: string; components: { type: string; about?: string }[] }[] {
    return this.extensions().map((extension) => {
      const data = this.files.get(`${EXTENSIONS}${extension}/components.json`) ?? this.files.get(`${EXTENSIONS}${extension}/component.json`);
      let list: unknown[] = [];
      try { list = data ? [JSON.parse(decode(data))].flat() : []; } catch { /* damaged; validate() reports it */ }
      const components = list.flatMap((c: any) => typeof c?.name === 'string' ? [{
        type: c.name,
        ...(typeof c.helpString === 'string' && c.helpString.trim() && { about: c.helpString.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) }),
      }] : []);
      return { extension, components };
    });
  }

  /** Unpacks an .aix file the way App Inventor does. Returns the names of its packages. */
  setExtension(aix: Uint8Array): string[] {
    let entries;
    try { entries = Object.entries(unzipSync(aix)).filter(([f]) => !f.endsWith('/')); } catch (e) { throw new Error(`Not a valid .aix file: ${(e as Error).message}`); }
    const packages = [...new Set(entries.map(([f]) => f.split('/')[0]!))];
    if (entries.some(([f]) => !f.includes('/') || f.split('/').some((part) => part === '' || part === '.' || part === '..'))) throw new Error('Not a valid .aix file: it contains unexpected paths.');
    for (const p of packages) {
      const descriptor = entries.find(([f]) => f === `${p}/components.json` || f === `${p}/component.json`);
      if (!descriptor) throw new Error(`Not a valid .aix file: ${p} has no component description.`);
      const types = extensionTypes(descriptor[1]);
      if (!types.length) throw new Error(`Not a valid .aix file: the component description of ${p} is empty or damaged.`);
      for (const [f, data] of this.files) {
        if (!f.startsWith(EXTENSIONS) || !/\/components?\.json$/.test(f) || packages.some((q) => f.startsWith(`${EXTENSIONS}${q}/`))) continue;
        const twice = extensionTypes(data).filter((t) => types.includes(t));
        if (twice.length) throw new Error(`${twice.join(', ')} is already in the project as part of ${f.slice(EXTENSIONS.length).split('/')[0]}. Ask the user to delete that extension in App Inventor first.`);
      }
      for (const f of [...this.files.keys()]) if (f.startsWith(`${EXTENSIONS}${p}/`)) this.files.delete(f);
    }
    for (const [f, data] of entries) this.files.set(EXTENSIONS + f, data);
    this.readExtensions();
    return packages;
  }

  /** The Android permissions that an extension adds to the app. */
  extensionPermissions(packages: string[]): string[] {
    const found = new Set<string>();
    for (const [f, data] of this.files) {
      if (!packages.some((p) => f.startsWith(`${EXTENSIONS}${p}/`)) || !/\/component_build_infos?\.json$/.test(f)) continue;
      let info: any;
      try { info = JSON.parse(decode(data)); } catch { found.add('unknown'); continue; }
      for (const c of Array.isArray(info) ? info : [info]) {
        for (const p of c?.permissions ?? []) found.add(String(typeof p === 'string' ? p : p?.name).replace(/^android\.permission\./, ''));
      }
    }
    return [...found].sort();
  }

  // --- checks

  validate(): Problem[] {
    const problems: Problem[] = [];
    const assets = new Set(this.assets().map((a) => a.name));
    for (const screen of this.screens()) {
      const add = (level: Problem['level'], message: string, blockId?: string) => problems.push({ level, screen, message, ...(blockId && { blockId }) });
      const design = this.design(screen);
      if (Number(design.YaVersion) > YA_VERSION) add('warning', `Saved by a newer App Inventor (${design.YaVersion}) than this tool knows (${YA_VERSION}).`);

      const names = new Set<string>();
      for (const { component: c } of walkComponents(design.Properties)) {
        if (names.has(c.$Name)) add('error', `Two components are named "${c.$Name}".`);
        names.add(c.$Name);
        const info = this.catalog.get(c.$Type);
        if (!info) { add('warning', `${c.$Name} has the unknown type ${c.$Type}. It may be retired or its extension may be missing.`); continue; }
        for (const [p, v] of Object.entries(c)) {
          if (info.properties[p]?.designer === 'asset' && typeof v === 'string' && v && !/^(https?:|file:|content:|\/)/.test(v) && !assets.has(v)) {
            add('error', `${c.$Name}.${p} refers to the asset "${v}", which is not in the project.`);
          }
        }
      }
      const ws = this.blocks(screen);
      const version = languageVersion(ws);
      if (version !== undefined && version > BLOCKS_VERSION) add('warning', `Blocks were saved by a newer App Inventor (language version ${version}).`);
      this.validateBlocks(ws, this.env(screen, ws), add);
    }
    return problems;
  }

  private validateBlocks(ws: Xml, env: Env, add: (level: Problem['level'], message: string, blockId?: string) => void): void {
    const declared = new Set<string>();
    for (const top of topBlocks(ws)) {
      const type = top.attrs.type ?? '';
      const id = top.attrs.id;
      const m = top.children.find((c) => c.tag === 'mutation')?.attrs ?? {};
      const name = top.children.find((c) => c.attrs.name === 'NAME')?.text;
      const key = type === 'component_event' ? `event handler ${m.instance_name ?? `any ${m.component_type}`}.${m.event_name}`
        : type === 'global_declaration' ? `global variable ${name}` : /^procedures_def(no)?return$/.test(type) ? `procedure ${name}` : undefined;
      if (!key) add('warning', `A loose ${type} block is not attached to any event or procedure, so it never runs.`, id);
      else if (declared.has(key)) add('error', `Duplicate ${key}.`, id);
      else declared.add(key);
    }
    for (const b of walkXml(ws)) {
      if (b.tag !== 'block') continue;
      const type = b.attrs.type ?? '';
      const id = b.attrs.id;
      const m = b.children.find((c) => c.tag === 'mutation')?.attrs ?? {};
      const filled = new Set(b.children.filter((c) => c.tag === 'value').map((c) => c.attrs.name));
      let sockets: string[] = [];
      if (type.startsWith('component_')) {
        const actual = m.instance_name ? env.components.get(m.instance_name) : undefined;
        if (m.instance_name && !actual) { add('error', `A block refers to the missing component "${m.instance_name}".`, id); continue; }
        if (actual && m.component_type && actual !== m.component_type) add('error', `A block treats ${m.instance_name} as ${m.component_type}, but it is a ${actual}.`, id);
        if (type === 'component_method') sockets = (env.catalog.get(m.component_type ?? '')?.methods[m.method_name ?? '']?.params ?? []).map((_, i) => `ARG${i}`);
        if (type === 'component_set_get' && m.set_or_get === 'set') sockets = ['VALUE'];
        if (m.is_generic === 'true' && type !== 'component_event') sockets.push('COMPONENT');
      } else if (/^procedures_call(no)?return$/.test(type)) {
        const proc = env.procedures.get(m.name ?? '');
        if (!proc) add('error', `A block calls the missing procedure "${m.name}".`, id);
        sockets = (proc?.params ?? []).map((_, i) => `ARG${i}`);
      } else if (type === 'lexical_variable_get' || type === 'lexical_variable_set') {
        const v = b.children.find((c) => c.attrs.name === 'VAR')?.text ?? '';
        if (v.startsWith('global ') && !env.globals.has(v.slice(7))) add('error', `A block uses the undefined variable "${v}".`, id);
        if (type.endsWith('set')) sockets = ['VALUE'];
      } else if (type === 'controls_if') {
        sockets = Array.from({ length: Number(m.elseif ?? 0) + 1 }, (_, i) => `IF${i}`);
      } else if (Object.hasOwn(BLOCKS, type)) {
        const info = BLOCKS[type]!;
        sockets = Object.entries(info.inputs).filter(([, c]) => c !== 'statements').map(([n]) => n);
        if (info.repeat) {
          const count = Number(m.items ?? 0);
          const logic = type.startsWith('logic_');
          for (let i = 0; i < count; i++) sockets.push(logic && i < 2 ? 'AB'[i]! : info.repeat.prefix + i);
        }
      }
      const empty = sockets.filter((s) => !filled.has(s));
      if (empty.length) add('warning', `${m.method_name ?? m.property_name ?? m.name ?? type} has an empty socket (${empty.join(', ')}).`, id);
    }
  }
}

// ------------------------------------------------------------ files on disk

const locks = new Map<string, Promise<unknown>>();

/** Runs operations on the same file one after another. */
export function exclusive<T>(file: string, run: () => Promise<T>): Promise<T> {
  const key = process.platform === 'win32' ? file.toLowerCase() : file;
  const result = (locks.get(key) ?? Promise.resolve()).then(run, run);
  const settled = result.catch(() => undefined).then(() => { if (locks.get(key) === settled) locks.delete(key); });
  locks.set(key, settled);
  return result;
}

const backupDir = (file: string) => path.join(path.dirname(file), BACKUP_DIR);
const backupPattern = (file: string) => {
  const base = path.basename(file, path.extname(file)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${base}\\.\\d{8}T\\d{9}Z\\.aia$`);
};

export async function listBackups(file: string): Promise<string[]> {
  if (!await exists(backupDir(file))) return [];
  const pattern = backupPattern(file);
  return (await fs.readdir(backupDir(file))).filter((f) => pattern.test(f)).sort().reverse();
}

/**
 * Keeps `data` as the only backup of `file`, then runs `change`. The older backup is removed only
 * after `change` has succeeded; if it fails, the older one stays instead.
 */
export async function backUp(file: string, data: Uint8Array, change?: () => Promise<void>): Promise<string> {
  const old = await listBackups(file);
  const base = path.basename(file, path.extname(file));
  let name: string;
  let time = Date.now();
  do name = `${base}.${new Date(time++).toISOString().replace(/[-:.]/g, '')}.aia`; while (old.includes(name));
  await replaceFile(path.join(backupDir(file), name), data);
  try {
    await change?.();
  } catch (e) {
    await fs.rm(path.join(backupDir(file), name), { force: true });
    throw e;
  }
  for (const o of old) await fs.rm(path.join(backupDir(file), o), { force: true });
  return name;
}

/** Writes a file in one step, so that it is never half written. */
export async function replaceFile(file: string, data: Uint8Array): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temp, data);
    await fs.rename(temp, file);
  } catch (e) {
    await fs.rm(temp, { force: true });
    throw e;
  }
}

/** Replaces a project file, keeping the previous state as its backup. Returns the backup name. */
export async function writeProject(file: string, data: Uint8Array): Promise<string | undefined> {
  const old = await exists(file) ? await fs.readFile(file) : undefined;
  if (old && Buffer.compare(old, data) === 0) return undefined; // Nothing to undo, so keep the existing backup.
  if (old) return backUp(file, old, () => replaceFile(file, data));
  await replaceFile(file, data);
  return undefined;
}

export async function readBackup(file: string): Promise<{ name: string; data: Uint8Array }> {
  const [name] = await listBackups(file);
  if (!name) throw new Error('There is no backup for this project.');
  const data = new Uint8Array(await fs.readFile(path.join(backupDir(file), name)));
  Project.parse(data);
  return { name, data };
}

export { exists };
