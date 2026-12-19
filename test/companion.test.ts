import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CompanionConnection, checkNode, parseList, type Net, type ReplValue } from '../src/companion.js';

class Signal<T extends unknown[]> {
  private readonly subs: ((...a: T) => void)[] = [];
  subscribe(f: (...a: T) => void) { this.subs.push(f); return { unSubscribe: () => undefined }; }
  execute(...a: T) { for (const f of this.subs) f(...a); }
}

/** A Companion behind a fake rendezvous server and a fake WebRTC connection. */
function fakeCompanion(answer: (code: string) => Omit<ReplValue, 'blockid'> | undefined, info: object = { version: '2.81', webrtc: 'true' }) {
  const sent: string[] = [];
  const posts: any[] = [];
  let code = '';
  const dc = {
    stateChanged: new Signal<[string]>(),
    onMessage: new Signal<[Buffer]>(),
    send(m: string) {
      sent.push(m);
      const framed = /^\(begin \(require <com\.google\.youngandroid\.runtime>\) \(process-repl-input "(m\d+)" \(begin (.*)\)\)\)$/s.exec(m);
      const v = framed && answer(framed[2]!);
      if (framed && v) setTimeout(() => dc.onMessage.execute(Buffer.from(JSON.stringify({ status: 'OK', values: [{ ...v, blockid: framed[1] }] }))), 1);
    },
  };
  const peer = {
    onIceCandidate: new Signal<[unknown]>(),
    connectionStateChange: new Signal<[string]>(),
    createDataChannel: () => dc,
    createOffer: async () => ({ type: 'offer', sdp: 'offer-sdp' }),
    setLocalDescription: async () => { peer.onIceCandidate.execute({ toJSON: () => ({ candidate: 'mine' }) }); },
    setRemoteDescription: async (d: { sdp: string }) => { expect(d.sdp).toBe('answer-sdp'); setTimeout(() => dc.stateChanged.execute('open'), 1); },
    addIceCandidate: async () => undefined,
    close: async () => undefined,
  };
  let polls = 0;
  const net: Net = {
    peer: () => peer as never,
    fetch: (async (url: string, init?: { method?: string; body?: string }) => {
      const text = (t: string) => ({ text: async () => t });
      if (init?.method === 'POST') { posts.push(JSON.parse(init.body!)); return text(''); }
      if (url === `https://rendezvous.appinventor.mit.edu/rendezvous/${createHash('sha1').update(code).digest('hex')}`) return text(polls++ ? JSON.stringify(info) : '');
      if (url === `https://rendezvous.appinventor.mit.edu/rendezvous2/${code}-r`) return text(JSON.stringify([{ offer: { type: 'answer', sdp: 'answer-sdp' } }, { candidate: { candidate: 'theirs' }, nonce: 7 }]));
      return text('');
    }) as never,
  };
  return { net, sent, posts, enter: async (c: string) => { code = c; }, code: () => code };
}

describe('CompanionConnection', () => {
  it('meets the Companion at the rendezvous server and opens WebRTC, as the website does', async () => {
    const f = fakeCompanion((yail) => (yail === '(+ 1 2)' ? { status: 'OK', type: 'return', value: '3' } : undefined));
    const c = await CompanionConnection.open(f.enter, f.net, 20_000);
    expect(f.code()).toMatch(/^[a-z]{6}$/);
    expect(c.info).toEqual({ version: '2.81', os: 'Android' });
    expect(f.posts).toContainEqual({ key: `${f.code()}-s`, webrtc: true, offer: { type: 'offer', sdp: 'offer-sdp' } });
    expect(f.posts).toContainEqual(expect.objectContaining({ key: `${f.code()}-s`, webrtc: true, candidate: { candidate: 'mine' } }));
    expect((await c.run('(+ 1 2)')).value).toBe('3');
    await c.run('(+ 1 2)');
    // protect-enum is defined once, before the first form.
    expect(f.sent.filter((m) => m.startsWith('(define-syntax protect-enum'))).toHaveLength(1);
    await c.close();
    expect(f.sent.at(-1)).toBe('#DONE#');
    await expect(c.run('(+ 1 2)')).rejects.toThrow(/closed/);
  }, 20_000);

  it('refuses Companions that are too old for WebRTC', async () => {
    const f = fakeCompanion(() => undefined, { version: '2.40', webrtc: 'false' });
    await expect(CompanionConnection.open(f.enter, f.net, 20_000)).rejects.toThrow(/2\.40 .* too old/);
  }, 20_000);

  it('copies media files and extensions to where the Companion looks for them', async () => {
    for (const [sdk, jar] of [[28, '/files/AppInventor/assets/external_comps/com.x/classes.jar'], [34, '/cache/external_comps/com.x/com.x.jar']] as const) {
      const f = fakeCompanion((yail) => {
        if (yail.includes('getReplAssetPath')) return { status: 'OK', type: 'return', value: `["/files/AppInventor/assets/", "/cache", ${sdk}]` };
        return { status: 'OK', type: 'return', value: '#t' };
      });
      const c = await CompanionConnection.open(f.enter, f.net, 20_000);
      await c.upload([{ name: 'cat.png', data: new Uint8Array([1, 2, 3]) }, { name: 'external_comps/com.x/classes.jar', data: new Uint8Array([4]) }], ['com.x']);
      const writes = f.sent.filter((m) => m.includes('FileOutputStream'));
      expect(writes[0]).toContain('(java.io.File "/files/AppInventor/assets/cat.png")');
      expect(writes[0]).toContain('(android.util.Base64:decode "AQID" 0)');
      expect(writes[1]).toContain(`(java.io.File "${jar}")`);
      expect(f.sent.some((m) => m.includes('setReadOnly'))).toBe(sdk === 34);
      expect(f.sent.some((m) => m.includes('(AssetFetcher:loadExtensions "[\\"com.x\\"]")'))).toBe(true);
      await c.close();
    }
  }, 40_000);
});

it('reads the lists the Companion writes', () => {
  expect(parseList('["/a b/", "c\\"d", 34]')).toEqual(['/a b/', 'c"d', '34']);
  expect(parseList('("/x/" "/y" 28)')).toEqual(['/x/', '/y', '28']);
});

it('explains that the connection needs Node.js 22', () => {
  expect(() => checkNode('20.11.0')).toThrow(/Node\.js 22 or newer, and this is 20\.11\.0/);
  expect(() => checkNode('22.0.0')).not.toThrow();
});
