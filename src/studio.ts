// Draws pictures for apps and shows the style previews, in a temporary Chrome of its own.
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { findChrome } from './browser.js';
import { type Flow, type FlowResult, describeProblem, describeStep } from './flows.js';
import { HERO_WIDTH, type OwnStyle, OwnStyles, headingArea } from './ownstyles.js';
import { contrast, rgb, type Rgb } from './shapes.js';
import { type Art, type Look, type Sample, drawArt, exampleHtml, getStyle, lookName } from './styles.js';

export const LANGUAGES = ['en', 'zh-TW'] as const;
export type Language = (typeof LANGUAGES)[number];

const WORDS = {
  en: {
    title: 'Choose a look for your app', hint: 'Click the one you like. Colours and texts can still be changed later.', random: 'Surprise me', saved: 'Your own',
    wish: 'Or describe the look you want', send: 'Design it', idea: 'For example: an old tea house, dark wood, quiet', change: 'For example: the second one, but brighter',
  },
  'zh-TW': {
    title: '選一個喜歡的風格', hint: '點一下喜歡的畫面。之後還可以再改顏色和文字。', random: '隨機選一個', saved: '你的風格',
    wish: '或說說你想要的感覺', send: '幫我設計', idea: '例如：像老茶館，深色木頭，安靜一點', change: '例如：第二個不錯，但再亮一點',
  },
} as const;
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Without the part for wishes, it is a picture to look at. */
const previewPage = (looks: Look[], sample: Sample, language: Language, live: boolean) => {
  const words = WORDS[language];
  const at = LANGUAGES.indexOf(language);
  const designed = looks.every((l) => typeof l !== 'string');
  return `<!DOCTYPE html><html lang="${language}"><meta charset="utf-8"><title>${words.title}</title><style>
    body{margin:0;background:#E9EAEC;color:#16181D;font-family:'Segoe UI','Microsoft JhengHei','PingFang TC',system-ui,sans-serif}
    header{display:flex;align-items:center;justify-content:space-between;gap:24px;max-width:1180px;margin:auto;padding:28px 24px 20px;box-sizing:border-box}
    h1{margin:0 0 4px;font-size:28px}p{margin:0;color:#50545E}
    #random,form button{font:600 16px inherit;font-family:inherit;padding:14px 24px;border:0;border-radius:12px;background:#16181D;color:#fff;cursor:pointer;white-space:nowrap}
    form{display:flex;align-items:center;gap:12px;max-width:1132px;margin:0 auto 28px;padding:0 24px}
    label{font-weight:600;white-space:nowrap}input{flex:1;min-width:0;font:16px inherit;font-family:inherit;padding:13px 16px;border:1px solid #8A8F99;border-radius:12px;background:#fff;color:inherit}
    main{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:28px 20px;max-width:1180px;margin:auto;padding:0 24px 40px;justify-items:center;box-sizing:border-box}
    main button{all:unset;cursor:pointer;width:288px}
    .phone{width:288px;height:560px;border-radius:26px;overflow:hidden;box-shadow:0 0 0 6px #16181D,0 14px 30px #0003;transition:transform .18s}
    .phone>div{zoom:.8}
    main button:hover .phone,main button:focus-visible .phone{transform:translateY(-6px);box-shadow:0 0 0 6px #1D5FD1,0 18px 34px #0004}
    b{display:block;margin:18px 0 2px;font-size:18px}small{font-size:14px;color:#50545E}
  </style><header><div><h1>${words.title}</h1><p>${words.hint}</p></div>${looks.length > 1 ? `<button id="random" data-style="random">${words.random}</button>` : ''}</header>
  ${live ? `<form><label for="wish">${words.wish}</label><input id="wish" maxlength="500" autocomplete="off" placeholder="${designed ? words.change : words.idea}"><button>${words.send}</button></form>` : ''}
  <main>${looks.map((l, i) => {
    const s = getStyle(l);
    return `<button data-style="${lookName(l)}" aria-label="${escape(s.names[at]!)}"><div class="phone">${exampleHtml(l, sample)}</div><b>${i + 1}. ${escape(s.names[at]!)}</b><small>${!designed && typeof l !== 'string' ? `${words.saved} · ` : ''}${escape(s.moods[at]!)}</small></button>`;
  }).join('')}</main></html>`;
};

const RUN_WORDS = {
  en: { title: 'Testing', passed: 'passed', failed: 'failed', running: 'Test running. Watch the emulator.', connecting: 'Starting the app …', good: 'Everything works.', bad: (n: number) => `${n} of the tests failed.` },
  'zh-TW': { title: '測試', passed: '通過', failed: '失敗', running: '測試中，請看模擬器。', connecting: '正在啟動 App …', good: '全部通過。', bad: (n: number) => `有 ${n} 項測試失敗。` },
} as const;

const runPage = (title: string, flows: Flow[], language: Language) => `<!DOCTYPE html><html lang="${language}"><meta charset="utf-8"><title>${escape(title)}</title><style>
    body{margin:0;background:#F4F4F1;color:#1B1D21;font:16px/1.5 'Segoe UI','Microsoft JhengHei','PingFang TC',system-ui,sans-serif}
    header{position:sticky;top:0;background:#1B1D21;color:#fff;padding:18px 20px}h1{margin:0;font-size:20px}#state{margin:2px 0 0;color:#C9CCD3}
    section{padding:14px 20px 12px;border-bottom:1px solid #D9D9D3}h2{margin:0;font-size:17px;display:flex;justify-content:space-between;gap:12px}
    h2 span{font-weight:600;white-space:nowrap}ol{margin:8px 0 0;padding-left:26px;display:none}section.on ol,section.bad ol{display:block}
    li{color:#6A6D75}li.done{color:#1B1D21}li.now{color:#1B1D21;font-weight:700;background:#FFE27A}li.wrong{color:#B3261E;font-weight:700}
    .ok h2 span{color:#1E7A3C}.bad h2 span{color:#B3261E}.why{margin:8px 0 0;color:#B3261E;overflow-wrap:anywhere}
  </style><header><h1>${escape(title)}</h1><p id="state">${RUN_WORDS[language].connecting}</p></header>
  ${flows.map((f) => `<section><h2>${escape(f.name)}<span></span></h2><ol>${f.steps.map((s) => `<li>${escape(describeStep(s, language))}</li>`).join('')}</ol></section>`).join('')}</html>`;

/** The window that shows which step of a test is running. Nothing here may disturb the test itself, so all problems are ignored. */
export interface RunWindow {
  step(flow: number, step: number): Promise<void>;
  done(flow: number, result: FlowResult): Promise<void>;
  finish(failed: number): Promise<void>;
}

/** The name of a style, or what the user would like instead. */
export type Choice = { style: string } | { wish: string } | 'random' | undefined;

export class Studio {
  private runs: Browser | undefined;
  readonly own: OwnStyles;
  constructor(private readonly dataDir: string, private readonly options: { chromePath?: string; headless?: boolean } = {}) { this.own = new OwnStyles(dataDir); }

  private async open(headless: boolean, args: string[] = []): Promise<Browser> {
    return chromium.launch({ executablePath: this.options.chromePath ?? process.env.CHROME_PATH ?? await findChrome(), headless: this.options.headless ?? headless, args, ignoreDefaultArgs: headless ? [] : ['--enable-automation'] });
  }

  /** Renders the drawings as files in the given order. Names ending in .jpg become JPEG, which suits large backgrounds. */
  async paint(style: Look, list: (Art & { name: string })[]): Promise<Uint8Array[]> {
    const drawings = list.map((a) => drawArt(style, a)); // Mistakes show up before Chrome starts.
    const browser = await this.open(true);
    try {
      // Three times the size, because phones have about three pixels per unit.
      const context = await browser.newContext({ deviceScaleFactor: 3, javaScriptEnabled: false, offline: true });
      const page = await context.newPage();
      const files: Uint8Array[] = [];
      for (const [i, a] of list.entries()) {
        await page.setViewportSize({ width: a.width, height: a.height });
        // As an image, a drawing can neither run scripts nor load anything.
        await page.setContent(`<style>*{margin:0}img{display:block;width:${a.width}px;height:${a.height}px}</style><img src="data:image/svg+xml;base64,${Buffer.from(drawings[i]!).toString('base64')}">`, { waitUntil: 'load' });
        const jpeg = /\.jpe?g$/i.test(a.name);
        files.push(new Uint8Array(await page.screenshot(jpeg ? { type: 'jpeg', quality: 90 } : { type: 'png', omitBackground: true })));
      }
      return files;
    } finally {
      await browser.close();
    }
  }

  /** A style other than the last one, so that apps do not all look the same. */
  async random(names: readonly string[]): Promise<string> {
    const last = await fs.readFile(this.lastFile, 'utf8').catch(() => '');
    const others = names.length > 1 ? names.filter((n) => n !== last) : names;
    return others[Math.floor(Math.random() * others.length)]!;
  }

  async remember(style: string): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.writeFile(this.lastFile, style);
  }

  private get lastFile(): string { return path.join(this.dataDir, 'last-style.txt'); }

  /** Own styles whose heading would be hard to read on their hero picture. */
  async heroProblems(styles: OwnStyle[]): Promise<string[]> {
    const browser = await this.open(true);
    try {
      const context = await browser.newContext({ offline: true });
      const page = await context.newPage();
      const problems: string[] = [];
      for (const s of styles) {
        const area = headingArea(s);
        const svg = `data:image/svg+xml;base64,${Buffer.from(drawArt(s, { kind: 'hero', width: HERO_WIDTH, height: s.heroHeight })).toString('base64')}`;
        const pixels = await page.evaluate(async ({ svg, area, w, h, ground }) => {
          const image = new Image();
          image.src = svg;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const c = canvas.getContext('2d')!;
          c.fillStyle = ground;
          c.fillRect(0, 0, w, h);
          c.drawImage(image, 0, 0, w, h);
          return [...c.getImageData(area.x, Math.round(area.y), area.width, Math.round(area.height)).data];
        }, { svg, area, w: HERO_WIDTH, h: s.heroHeight, ground: s.colours.background });
        let bad = 0;
        for (let i = 0; i < pixels.length; i += 4) if (contrast(pixels.slice(i, i + 3) as Rgb, rgb(s.colours.onHero)) < 4.5) bad++;
        const share = bad / (pixels.length / 4);
        if (share > 0.05) problems.push(`${s.name}: onHero is hard to read on ${Math.round(share * 100)}% of the hero behind the heading (x ${area.x} to ${area.x + area.width}, y ${Math.round(area.y)} to ${Math.round(area.y + area.height)}); needs contrast 4.5`);
      }
      return problems;
    } finally {
      await browser.close();
    }
  }

  /** All previews as one picture. */
  async picture(looks: Look[], sample: Sample, language: Language): Promise<{ file: string; data: Buffer }> {
    const html = previewPage(looks, sample, language, false);
    const browser = await this.open(true);
    try {
      const page = await browser.newPage({ viewport: { width: 1180, height: 900 } });
      await page.setContent(html, { waitUntil: 'load' });
      const data = await page.screenshot({ fullPage: true, type: 'jpeg', quality: 85 });
      const file = path.join(this.dataDir, 'style-previews.jpg');
      await fs.mkdir(this.dataDir, { recursive: true });
      await fs.writeFile(file, data);
      return { file, data };
    } finally {
      await browser.close();
    }
  }

  /** Prints a page that needs nothing from outside as PDF. */
  async print(html: string): Promise<Uint8Array> {
    const browser = await this.open(true);
    try {
      const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
      const page = await context.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      return new Uint8Array(await page.pdf({
        preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
        footerTemplate: '<div style="width:100%;text-align:center;font:9px sans-serif;color:#5C6068"><span class="pageNumber"></span></div>',
      }));
    } finally {
      await browser.close();
    }
  }

  /** Opens a window that lists the tests. It stays open until the next run or until the user closes it. */
  async showRun(app: string, flows: Flow[], language: Language): Promise<RunWindow> {
    await this.runs?.close().catch(() => undefined);
    const words = RUN_WORDS[language];
    this.runs = await this.open(false, ['--window-size=420,600', '--window-position=0,0']);
    const page = await this.runs.newPage({ viewport: null });
    await page.setContent(runPage(`${words.title}：${app}`.replace('：', language === 'en' ? ': ' : '：'), flows, language), { waitUntil: 'load' });
    // The lower left corner covers the least of an emulator that fills most of the screen.
    const cdp = await page.context().newCDPSession(page);
    const { windowId, bounds } = await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { left: 0, top: Math.max(0, await page.evaluate(() => screen.availHeight) - (bounds.height ?? 600)) } });
    await page.bringToFront();
    const quietly = (work: Promise<unknown>) => work.then(() => undefined, () => undefined);
    return {
      step: (flow, step) => quietly(page.evaluate(([f, s, text]) => {
        document.querySelector('#state')!.textContent = text;
        document.querySelectorAll('section').forEach((e, i) => {
          e.classList.toggle('on', i === f);
          if (i !== f) return;
          e.querySelectorAll('li').forEach((li, k) => { li.className = k < s ? 'done' : k === s ? 'now' : ''; });
          e.scrollIntoView({ block: 'center' });
        });
      }, [flow, step, words.running] as const)),
      done: (flow, result) => quietly(page.evaluate(([f, ok, label, wrong, why]) => {
        const e = document.querySelectorAll('section')[f]!;
        e.className = ok ? 'ok' : 'bad';
        e.querySelector('span')!.textContent = label;
        if (ok) return;
        e.querySelectorAll('li').forEach((li, k) => { li.className = k < wrong ? 'done' : k === wrong ? 'wrong' : ''; });
        const p = document.createElement('p');
        p.className = 'why';
        p.textContent = why;
        e.append(p);
      }, [flow, result.passed, result.passed ? words.passed : words.failed, (result.failedStep ?? 0) - 1, describeProblem(result, flows[flow]!, language)] as const)),
      finish: (failed) => quietly(page.evaluate((text) => { document.querySelector('#state')!.textContent = text; }, failed ? words.bad(failed) : words.good)),
    };
  }

  /** Lets the user click a preview or describe something else. Undefined if the window is closed or the time is up. */
  async choose(looks: Look[], sample: Sample, language: Language, timeout: number): Promise<Choice> {
    const html = previewPage(looks, sample, language, true);
    const names = new Set(looks.map(lookName));
    const browser = await this.open(false, ['--window-size=1240,960']);
    let timer: NodeJS.Timeout | undefined;
    try {
      const page = await browser.newPage({ viewport: null });
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => resolve(undefined), timeout);
        page.once('close', () => resolve(undefined));
        browser.once('disconnected', () => resolve(undefined));
        (async () => {
          await page.exposeFunction('chosen', (name: string) => { if (name === 'random') resolve(name); else if (names.has(name)) resolve({ style: name }); });
          await page.exposeFunction('wished', (wish: string) => { if (wish.trim()) resolve({ wish: wish.trim().slice(0, 500) }); });
          await page.setContent(html, { waitUntil: 'load' });
          await page.evaluate(() => {
            const answer = window as unknown as { chosen(name: string): void; wished(text: string): void };
            document.addEventListener('click', (e) => {
              const name = (e.target as Element).closest<HTMLElement>('[data-style]')?.dataset.style;
              if (name) answer.chosen(name);
            });
            document.querySelector('form')!.addEventListener('submit', (e) => {
              e.preventDefault();
              answer.wished(document.querySelector<HTMLInputElement>('#wish')!.value);
            });
          });
          await page.bringToFront();
        })().catch(reject);
      });
    } finally {
      clearTimeout(timer);
      await browser.close();
    }
  }
}
