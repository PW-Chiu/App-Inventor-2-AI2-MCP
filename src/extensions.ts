// Finds App Inventor extensions on the web.
//
// Sources are MIT's own list and the "Extensions" category of the App Inventor community. The
// community asks programs not to use its search, so its list of topics is kept here and searched
// locally. Files attached there are only for signed-in members; those the user downloads by hand.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const MIT = 'https://mit-cml.github.io/extensions/';
const COMMUNITY = 'https://community.appinventor.mit.edu';
const KEEP = 7 * 24 * 3600_000;
const MAX_SIZE = 40 * 1024 * 1024;

interface Entry { id: string; title: string; about?: string; tags: string[]; price: 'free' | 'paid' | 'not stated'; likes?: number; updated?: string; page: string; file?: string }
export interface Found { id: string; title: string; about?: string; source: 'MIT' | 'community'; price: Entry['price']; likes?: number; updated?: string; page: string }
export interface ExtensionFile { name: string; url: string; byHand?: true }
export interface Details { title: string; author: string; page: string; price: Entry['price']; text: string; files: ExtensionFile[]; links: string[] }

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…' };
const unescape = (s: string) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
  const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : undefined;
  return code === undefined ? entities[name] ?? all : code <= 0x10ffff ? String.fromCodePoint(code) : '';
});
const toText = (html: string) => unescape(html.replace(/<(br|\/p|\/li|\/h\d|\/tr|\/div|\/pre)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')).replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
const linksIn = (html: string, base: string) => [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)].flatMap((m) => {
  try { return [{ url: new URL(unescape(m[1]!), base), text: toText(m[2]!) }]; } catch { return []; }
});
const isAix = (u: URL) => u.protocol === 'https:' && /\.aix$/i.test(u.pathname);
const isAttachment = (u: URL) => u.origin === COMMUNITY;
const allowed = (u: URL) => u.protocol === 'https:' && !u.port && /^(mit-cml\.github\.io|iot\.appinventor\.mit\.edu|github\.com|[\w-]+\.githubusercontent\.com)$/.test(u.hostname);
// The category also contains questions and extensions that no longer work.
const isDoubtful = (title: string) => /\?\s*$|^\W*(how|help|please|why|can|is|are|need|error|problem)\b|\b(help|discontinued|deprecated|not working)\b/i.test(title);
const priceOf = (title: string, tags: string[]): Entry['price'] =>
  /\bpaid\b|\bpremium\b/i.test(title) || tags.includes('paid-extension') ? 'paid' : /\bfree\b|\bopen[- ]source\b|\bF\/?OSS?\b/i.test(title) || tags.includes('free-extension') ? 'free' : 'not stated';

export class ExtensionFinder {
  private index: Entry[] | undefined;
  private readonly files = new Map<string, Uint8Array>();
  constructor(private readonly dataDir: string, private readonly request: typeof fetch = fetch, private readonly pause = 300) {}

  /** Entries that contain the words, best first. */
  async search(words: string[], paid = false): Promise<{ total: number; results: Found[] }> {
    const wanted = [...new Set(words.flatMap((w) => w.toLowerCase().split(/[^\p{L}\p{N}]+/u)).filter((w) => w.length > 1 && !/^(extensions?|app|inventor|the|for|and|an|of|to|with)$/.test(w)))];
    if (!wanted.length) throw new Error('Give at least one specific English word, for example "barcode".');
    const scored = (await this.load()).filter((e) => paid || e.price !== 'paid').flatMap((e) => {
      // "BluetoothPrinter" also counts as "bluetooth printer".
      const split = (s: string) => ` ${s.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')} ${s}`.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
      const title = split(e.title);
      const rest = split(`${e.tags.join(' ')} ${e.about ?? ''}`);
      const hits = wanted.map((w) => title.includes(` ${w}`) ? 3 : rest.includes(` ${w}`) ? 2 : title.includes(w) ? 1 : 0);
      const matched = hits.filter((h) => h).length;
      if (!matched) return [];
      return [{ e, score: matched * 10 + hits.reduce<number>((a, b) => a + b, 0) + (e.file ? 4 : Math.log10(1 + (e.likes ?? 0)) * 2) + (e.price === 'free' ? 1 : 0) - (isDoubtful(e.title) ? 12 : 0) }];
    }).sort((a, b) => b.score - a.score);
    return {
      total: scored.length,
      results: scored.slice(0, 12).map(({ e: { tags: _, file, ...e } }) => ({ ...e, source: file ? 'MIT' : 'community' })),
    };
  }

  /** The description of an entry, and its .aix files. */
  async details(id: string): Promise<Details> {
    if (id.startsWith('mit:')) {
      const e = (await this.load()).find((x) => x.id === id);
      if (!e) throw new Error(`There is no extension "${id}". Use find_extension.`);
      return { title: e.title, author: 'see the page', page: e.page, price: e.price, text: e.about ?? '', files: [{ name: path.posix.basename(new URL(e.file!).pathname), url: e.file! }], links: [] };
    }
    const number = /^topic:(\d+)$/.exec(id)?.[1];
    if (!number) throw new Error('id must come from find_extension.');
    const topic = await this.json(`${COMMUNITY}/t/${number}.json`);
    const posts: any[] = topic.post_stream.posts;
    const author = posts[0].username;
    // Newer versions are often attached to later posts. Only the author's count.
    const links = posts.filter((p) => p.username === author).reverse().flatMap((p) => linksIn(p.cooked, COMMUNITY));
    const files = new Map<string, ExtensionFile>();
    for (const { url, text } of links) {
      if (isAix(url)) files.set(url.href, { name: /\.aix$/i.test(text) ? text : path.posix.basename(url.pathname), url: url.href, ...(!allowed(url) && { byHand: true as const }) });
    }
    const repositories = new Set(links.flatMap(({ url }) => url.hostname === 'github.com' ? /^\/([\w.-]+\/[\w.-]+?)(\.git)?(\/|$)/.exec(url.pathname)?.[1] ?? [] : []));
    for (const r of [...repositories].slice(0, 3)) for (const f of await this.repositoryFiles(r)) files.set(f.url, f);
    const tags = (topic.tags ?? []).map((t: any) => typeof t === 'string' ? t : t.name);
    const text = toText(posts[0].cooked);
    return {
      title: topic.title, author, page: `${COMMUNITY}/t/${number}`, price: priceOf(topic.title, tags),
      text: text.length > 5000 ? `${text.slice(0, 5000)} [...]` : text,
      files: [...files.values()].sort((a, b) => Number(!!a.byHand) - Number(!!b.byHand)).slice(0, 15),
      links: [...new Set(links.filter(({ url }) => url.origin !== COMMUNITY && !isAix(url) && url.protocol === 'https:').map(({ url }) => url.href))].slice(0, 15),
    };
  }

  /** .aix files in the latest release and in the main branch of a GitHub repository. */
  private async repositoryFiles(name: string): Promise<ExtensionFile[]> {
    const api = `https://api.github.com/repos/${name}`;
    const [release, tree] = await Promise.all([`${api}/releases/latest`, `${api}/git/trees/HEAD?recursive=1`].map((u) => this.json(u).catch(() => undefined)));
    return [
      ...(release?.assets ?? []).filter((a: any) => /\.aix$/i.test(a.name)).map((a: any) => ({ name: a.name, url: a.browser_download_url })),
      ...(tree?.tree ?? []).filter((t: any) => /\.aix$/i.test(t.path)).slice(0, 10)
        .map((t: any) => ({ name: path.posix.basename(t.path), url: `https://github.com/${name}/raw/HEAD/${t.path.split('/').map(encodeURIComponent).join('/')}` })),
    ];
  }

  /** Downloads an .aix file into memory. Asking the user, and checking the contents, is up to the caller. */
  async download(address: string): Promise<Uint8Array> {
    let url: URL;
    try { url = new URL(address); } catch { throw new Error('source is not a valid web address.'); }
    if (!isAix(url)) throw new Error('source must be an https address ending in .aix.');
    const byHand = 'Ask the user to download the file in their browser, then call add_extension with its path on the computer.';
    if (isAttachment(url)) throw new Error(`Files in the App Inventor community can only be downloaded by signed-in members. ${byHand} It usually ends up in ${path.join(os.homedir(), 'Downloads')}.`);
    if (!allowed(url)) throw new Error(`Files are only downloaded from MIT and GitHub, not from ${url.hostname}. ${byHand}`);
    const known = this.files.get(url.href); // What the user agreed to must be what is added.
    if (known) return known;
    let at = url.hostname === 'github.com' ? new URL(url.href.replace(/^(https:\/\/github\.com\/[^/]+\/[^/]+)\/blob\//, '$1/raw/')) : url;
    for (let hops = 0; hops < 6; hops++) {
      const r = await this.request(at, { redirect: 'manual', signal: AbortSignal.timeout(60_000) });
      const next = r.status >= 300 && r.status < 400 && r.headers.get('location');
      if (next) {
        await r.body?.cancel();
        at = new URL(next, at);
        if (!allowed(at)) throw new Error(`The download leads to ${at.hostname}, which is not MIT or GitHub. ${byHand}`);
        continue;
      }
      if (!r.ok || !r.body) throw new Error(`The file could not be downloaded (HTTP ${r.status}).`);
      const parts: Uint8Array[] = [];
      let size = 0;
      for await (const part of r.body as unknown as AsyncIterable<Uint8Array>) {
        size += part.length;
        if (size > MAX_SIZE) throw new Error('The file is larger than 40 MB.');
        parts.push(part);
      }
      const data = new Uint8Array(Buffer.concat(parts));
      this.files.set(url.href, data);
      return data;
    }
    throw new Error('The download is redirected too often.');
  }

  private async json(url: string): Promise<any> {
    const r = await this.request(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`${new URL(url).hostname} did not answer as expected (HTTP ${r.status}).`);
    return r.json();
  }

  private async load(): Promise<Entry[]> {
    if (this.index) return this.index;
    const cache = path.join(this.dataDir, 'extensions.json');
    const saved = await fs.readFile(cache, 'utf8').then((t) => JSON.parse(t) as { time: number; entries: Entry[] }).catch(() => undefined);
    if (saved && Date.now() - saved.time < KEEP) return this.index = saved.entries;
    try {
      const entries = [...await this.readMit(), ...await this.readCommunity()];
      await fs.mkdir(this.dataDir, { recursive: true });
      await fs.writeFile(cache, JSON.stringify({ time: Date.now(), entries }));
      return this.index = entries;
    } catch (e) {
      if (!saved) throw new Error(`The list of extensions could not be loaded: ${(e as Error).message}`);
      console.error(`Using the old list of extensions: ${(e as Error).message}`);
      return saved.entries;
    }
  }

  private async readMit(): Promise<Entry[]> {
    const r = await this.request(MIT, { signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`MIT's list did not load (HTTP ${r.status}).`);
    return [...(await r.text()).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].flatMap(([, row]) => {
      const file = linksIn(row!, MIT).find((l) => isAix(l.url));
      const [title, about, author, version] = [...row!.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => toText(m[1]!).replace(/\n/g, ' '));
      return file && title ? [{ id: `mit:${title}`, title, about: `${about} By ${author}.`, tags: [], price: 'free' as const, ...(/^\d{8}$/.test(version ?? '') && { updated: version!.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3') }), page: MIT, file: file.url.href }] : [];
    });
  }

  private async readCommunity(): Promise<Entry[]> {
    const topics = new Map<number, Entry>();
    for (let page = 0; page < 50; page++) {
      const list = (await this.json(`${COMMUNITY}/c/extensions/17.json?per_page=100&page=${page}`)).topic_list;
      for (const t of list.topics) {
        const tags = (t.tags ?? []).map((x: any) => typeof x === 'string' ? x : x.name);
        topics.set(t.id, { id: `topic:${t.id}`, title: t.title, tags, price: priceOf(t.title, tags), likes: t.like_count, updated: t.last_posted_at?.slice(0, 10), page: `${COMMUNITY}/t/${t.id}` });
      }
      if (!list.more_topics_url) break;
      await new Promise((r) => { setTimeout(r, this.pause); }); // Be gentle with the site.
    }
    return [...topics.values()];
  }
}
