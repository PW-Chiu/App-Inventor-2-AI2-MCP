// Talks to MIT's AI Companion directly, without the App Inventor website: the same rendezvous
// and WebRTC connection that the website opens (appinventor/blocklyeditor/src/replmgr.js), and
// the same YAIL that it sends. Used to run .aia files, which are not in the account.
import { createHash, randomInt } from 'node:crypto';
import type { RTCDataChannel, RTCPeerConnection } from 'werift';
import { chunks, forRepl, PROTECT_ENUM, yailString, type ScreenYail } from './yail.js';

const RENDEZVOUS = 'https://rendezvous.appinventor.mit.edu/rendezvous/';
const RENDEZVOUS2 = 'https://rendezvous.appinventor.mit.edu/rendezvous2/';
const ICE = [{ urls: 'turn:turn.appinventor.mit.edu:3478', username: 'oh', credential: 'boy' }];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What the Companion reports when it answers. */
export interface CompanionInfo { version: string; os: string }

/** One value the Companion sends back. Values of type "return" answer what was sent. */
export interface ReplValue { status: string; type: string; value: string; blockid: string }

/** Reads a list of texts and numbers as the Companion writes it, such as ("a" "b" 34). */
export function parseList(value: string): string[] {
  return [...value.matchAll(/"((?:[^"\\]|\\.)*)"|(-?\d+)/g)].map((m) => m[2] ?? m[1]!.replace(/\\(.)/g, '$1'));
}

/** The code the user, or adb, types into the Companion: six lowercase letters. */
export function newCode(): string {
  return Array.from({ length: 6 }, () => String.fromCharCode(97 + randomInt(26))).join('');
}

export interface Net {
  fetch: typeof fetch;
  peer: (iceServers: { urls: string; username?: string; credential?: string }[]) => RTCPeerConnection | Promise<RTCPeerConnection>;
}
const realNet: Net = {
  fetch: (...a) => fetch(...a),
  // Loaded only here: werift needs a newer Node.js than the rest of the server.
  peer: async (iceServers) => new (await import('werift')).RTCPeerConnection({ iceServers }),
};

/** werift, which makes the WebRTC connection, needs Node.js 22. */
export function checkNode(version = process.versions.node): void {
  if (Number(version.split('.')[0]) < 22) {
    throw new Error(`Running an .aia file without the website needs Node.js 22 or newer, and this is ${version}. Ask the user to update Node.js, or upload the file with upload_project and test it from the account.`);
  }
}

/** A live connection to one Companion. */
export class CompanionConnection {
  private next = 0;
  private macros = false;
  private readonly waiting = new Map<string, (v: ReplValue) => void>();
  private readonly listeners: ((v: ReplValue) => void)[] = [];
  closed = false;

  private constructor(readonly info: CompanionInfo, private readonly pc: RTCPeerConnection, private readonly dc: RTCDataChannel) {
    dc.onMessage.subscribe((m) => {
      let reply: { status?: string; values?: ReplValue[] };
      try { reply = JSON.parse(m.toString()); } catch { return; }
      for (const v of reply.values ?? []) {
        const answer = v.type === 'return' && this.waiting.get(v.blockid);
        if (answer) { this.waiting.delete(v.blockid); answer(v); }
        for (const l of this.listeners) l(v);
      }
    });
    dc.stateChanged.subscribe((s) => { if (s === 'closed') this.end(); });
    pc.connectionStateChange.subscribe((s) => { if (s === 'failed' || s === 'closed') this.end(); });
  }

  /**
   * Waits for the Companion that `enter` gives the code to, and opens a WebRTC connection to it.
   * The website does the same when the user picks Connect > AI Companion.
   */
  static async open(enter: (code: string) => Promise<void>, net: Net = realNet, wait = 60_000): Promise<CompanionConnection> {
    if (net === realNet) checkNode();
    const code = newCode();
    await enter(code);
    // The Companion announces itself under the sha1 of the code.
    const key = createHash('sha1').update(code).digest('hex');
    const end = Date.now() + wait;
    let info: Record<string, any> | undefined;
    while (!info) {
      const text = await (await net.fetch(RENDEZVOUS + key)).text().catch(() => '');
      if (text) info = JSON.parse(text);
      else if (Date.now() > end) throw new Error('The AI Companion did not answer. Check that the emulator has internet access, then try again.');
      else await sleep(1000);
    }
    if (info.webrtc !== 'true') throw new Error(`Version ${info.version} of the AI Companion is too old to connect without the website. Ask the user to update MIT AI2 Companion.`);
    const rendezvous2 = String(info.rendezvous2 ?? RENDEZVOUS2).replace(/\/?$/, '/');
    const ice = Array.isArray(info.iceservers) ? info.iceservers.map((s: any) => ({ urls: s.server, username: s.username, credential: s.password })) : ICE;
    const post = (body: object) => net.fetch(rendezvous2, { method: 'POST', body: JSON.stringify({ key: `${code}-s`, webrtc: true, ...body }) }).catch(() => undefined);

    const pc = await net.peer(ice);
    const dc = pc.createDataChannel('data');
    pc.onIceCandidate.subscribe((c) => { if (c) void post({ nonce: randomInt(1, 10001), candidate: c.toJSON() }); });
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await post({ offer: { type: offer.type, sdp: offer.sdp } });

    const opened = new Promise<void>((resolve) => dc.stateChanged.subscribe((s) => { if (s === 'open') resolve(); }));
    let answered = false;
    const seen = new Set<number>();
    let done = false;
    const signalling = (async () => {
      await sleep(1000);
      while (!done) {
        const text = await (await net.fetch(`${rendezvous2}${code}-r`)).text().catch(() => '');
        if (text.startsWith('[')) for (const hunk of JSON.parse(text)) {
          if (hunk.offer && !answered) { answered = true; await pc.setRemoteDescription(hunk.offer); }
          else if (hunk.candidate && answered && !seen.has(hunk.nonce)) { seen.add(hunk.nonce); await pc.addIceCandidate(hunk.candidate).catch(() => undefined); }
        }
        await sleep(700);
      }
    })();
    try {
      const left = Math.max(end - Date.now(), 20_000);
      await Promise.race([opened, sleep(left).then(() => { throw new Error('The connection to the AI Companion could not be opened.'); })]);
    } catch (e) {
      await pc.close().catch(() => undefined);
      throw e;
    } finally {
      done = true;
      await signalling.catch(() => undefined);
    }
    return new CompanionConnection({ version: String(info.version ?? ''), os: String(info.os ?? 'Android') }, pc, dc);
  }

  /** Called with every value the Companion sends, such as errors of the app or a screen switch. */
  onValue(listener: (v: ReplValue) => void): void {
    this.listeners.push(listener);
  }

  /** Runs YAIL in the Companion and resolves to its result. */
  run(code: string, wait = 30_000): Promise<ReplValue> {
    if (this.closed) return Promise.reject(new Error('The connection to the AI Companion was closed. Call connect_companion again.'));
    const id = `"m${++this.next}"`;
    const plain = id.slice(1, -1);
    const result = new Promise<ReplValue>((resolve, reject) => {
      const timer = setTimeout(() => { this.waiting.delete(plain); reject(new Error('The AI Companion did not answer in time.')); }, wait);
      this.waiting.set(plain, (v) => { clearTimeout(timer); resolve(v); });
    });
    if (!this.macros) { this.dc.send(PROTECT_ENUM); this.macros = true; }
    for (const piece of chunks(forRepl(code, id), `Q${this.next}`)) this.dc.send(piece);
    return result;
  }

  /**
   * Gives the Companion the project's media files and extensions. The website lets the Companion
   * download them from the account; here their bytes go over the connection, in pieces.
   */
  async upload(assets: { name: string; data: Uint8Array }[], extensions: string[]): Promise<void> {
    const where = await this.run('(list (com.google.appinventor.components.runtime.util.QUtil:getReplAssetPath (com.google.appinventor.components.runtime.Form:getActiveForm) #t)'
      + ' (invoke (invoke (com.google.appinventor.components.runtime.Form:getActiveForm) \'getCacheDir) \'getAbsolutePath) android.os.Build$VERSION:SDK_INT)');
    const [assetDir, cacheDir, sdk] = parseList(where.value);
    if (where.status !== 'OK' || !assetDir || !cacheDir) throw new Error(`The AI Companion did not say where its files go: ${where.value}`);
    for (const a of assets) {
      // Where the Companion's own AssetFetcher puts a file (getDestinationFile).
      let target = assetDir.replace(/\/?$/, '/') + a.name;
      const ext = /^external_comps\/([^/]+)\/(.*)$/.exec(a.name);
      if (ext && Number(sdk) >= 34) target = `${cacheDir}/external_comps/${ext[1]}/${ext[2] === 'classes.jar' ? `${ext[1]}.jar` : ext[2]}`;
      const text = Buffer.from(a.data).toString('base64');
      const size = 12_000;
      for (let i = 0; i === 0 || i < text.length; i += size) {
        const piece = text.slice(i, i + size);
        const done = await this.run(`(let* ((f (java.io.File ${yailString(target)})) (o (begin (invoke (invoke f 'getParentFile) 'mkdirs) (java.io.FileOutputStream f ${i ? '#t' : '#f'}))))`
          + ` (invoke o 'write (android.util.Base64:decode ${yailString(piece)} 0)) (invoke o 'close) #t)`, 60_000);
        if (done.status !== 'OK') throw new Error(`${a.name} could not be copied to the AI Companion: ${done.value}`);
      }
      // Android 14 loads only extensions that cannot be changed.
      if (ext && Number(sdk) >= 34 && ext[2] === 'classes.jar') await this.run(`(invoke (java.io.File ${yailString(target)}) 'setReadOnly)`);
    }
    await this.run("(invoke (com.google.appinventor.components.runtime.Form:getActiveForm) 'setAssetsLoaded)");
    const loaded = await this.run(`(AssetFetcher:loadExtensions ${yailString(JSON.stringify(extensions))})`, 60_000);
    if (loaded.status !== 'OK') throw new Error(`The AI Companion could not load the extensions: ${loaded.value}`);
  }

  /** Shows one screen of the app: components first, then the blocks, then its Initialize event. */
  async show(screen: ScreenYail): Promise<{ blockId?: string; message: string }[]> {
    const problems: { blockId?: string; message: string }[] = [];
    const check = (v: ReplValue, blockId?: string) => { if (v.status !== 'OK') problems.push({ ...blockId && { blockId }, message: v.value }); };
    for (const part of screen.components) check(await this.run(part));
    for (const b of screen.blocks) check(await this.run(b.code), b.id);
    check(await this.run(screen.initialize));
    return problems;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    try { this.dc.send('#DONE#'); } catch { /* already gone */ }
    await sleep(300);
    this.end();
    await this.pc.close().catch(() => undefined);
  }

  private end(): void {
    this.closed = true;
    for (const [, answer] of this.waiting) answer({ status: 'NOK', type: 'return', value: 'The connection to the AI Companion was closed.', blockid: '' });
    this.waiting.clear();
  }
}
