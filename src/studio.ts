// Draws pictures for apps and shows the style previews, in a temporary Chrome of its own.
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { findChrome } from './browser.js';
import { type Art, type Sample, type StyleName, STYLES, drawArt, exampleHtml, styleNames } from './styles.js';

export const LANGUAGES = ['en', 'zh-TW', 'zh-CN'] as const;
export type Language = (typeof LANGUAGES)[number];

const WORDS = {
  en: { title: 'Choose a look for your app', hint: 'Click the one you like. Colours and texts can still be changed later.', random: 'Surprise me' },
  'zh-TW': { title: '選一個喜歡的風格', hint: '點一下喜歡的畫面。之後還可以再改顏色和文字。', random: '隨機選一個' },
  'zh-CN': { title: '选一个喜欢的风格', hint: '点一下喜欢的画面。之后还可以再改颜色和文字。', random: '随机选一个' },
} as const;

const previewPage = (sample: Sample, language: Language) => {
  const words = WORDS[language];
  const at = LANGUAGES.indexOf(language);
  return `<!DOCTYPE html><html lang="${language}"><meta charset="utf-8"><title>${words.title}</title><style>
    body{margin:0;background:#E9EAEC;color:#16181D;font-family:'Segoe UI','Microsoft JhengHei','PingFang TC',system-ui,sans-serif}
    header{display:flex;align-items:center;justify-content:space-between;gap:24px;max-width:1180px;margin:auto;padding:28px 24px 20px}
    h1{margin:0 0 4px;font-size:28px}p{margin:0;color:#50545E}
    #random{font:600 16px inherit;font-family:inherit;padding:14px 24px;border:0;border-radius:12px;background:#16181D;color:#fff;cursor:pointer;white-space:nowrap}
    main{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:28px 20px;max-width:1180px;margin:auto;padding:0 24px 40px;justify-items:center}
    main button{all:unset;cursor:pointer;width:288px}
    .phone{width:288px;height:560px;border-radius:26px;overflow:hidden;box-shadow:0 0 0 6px #16181D,0 14px 30px #0003;transition:transform .18s}
    .phone>div{transform:scale(.8);transform-origin:0 0}
    main button:hover .phone,main button:focus-visible .phone{transform:translateY(-6px);box-shadow:0 0 0 6px #1D5FD1,0 18px 34px #0004}
    b{display:block;margin:18px 0 2px;font-size:18px}small{font-size:14px;color:#50545E}
  </style><header><div><h1>${words.title}</h1><p>${words.hint}</p></div><button id="random" data-style="random">${words.random}</button></header>
  <main>${styleNames.map((n, i) => `<button data-style="${n}" aria-label="${STYLES[n].names[at]}"><div class="phone">${exampleHtml(n, sample)}</div><b>${i + 1}. ${STYLES[n].names[at]}</b><small>${STYLES[n].moods[at]}</small></button>`).join('')}</main></html>`;
};

export class Studio {
  constructor(private readonly dataDir: string, private readonly options: { chromePath?: string; headless?: boolean } = {}) {}

  private async open(headless: boolean, args: string[] = []): Promise<Browser> {
    return chromium.launch({ executablePath: this.options.chromePath ?? process.env.CHROME_PATH ?? await findChrome(), headless: this.options.headless ?? headless, args, ignoreDefaultArgs: headless ? [] : ['--enable-automation'] });
  }

  /** Renders the drawings as files in the given order. Names ending in .jpg become JPEG, which suits large backgrounds. */
  async paint(style: StyleName, list: (Art & { name: string })[]): Promise<Uint8Array[]> {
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
  async random(): Promise<StyleName> {
    const last = await fs.readFile(this.lastFile, 'utf8').catch(() => '');
    const others = styleNames.filter((n) => n !== last);
    return others[Math.floor(Math.random() * others.length)]!;
  }

  async remember(style: StyleName): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });
    await fs.writeFile(this.lastFile, style);
  }

  private get lastFile(): string { return path.join(this.dataDir, 'last-style.txt'); }

  /** All previews as one picture. */
  async picture(sample: Sample, language: Language): Promise<{ file: string; data: Buffer }> {
    const html = previewPage(sample, language);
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

  /** Lets the user click a preview. Undefined if the window is closed or the time is up. */
  async choose(sample: Sample, language: Language, timeout: number): Promise<StyleName | 'random' | undefined> {
    const html = previewPage(sample, language);
    const browser = await this.open(false, ['--window-size=1240,960']);
    let timer: NodeJS.Timeout | undefined;
    try {
      const page = await browser.newPage({ viewport: null });
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => resolve(undefined), timeout);
        page.once('close', () => resolve(undefined));
        browser.once('disconnected', () => resolve(undefined));
        (async () => {
          await page.exposeFunction('chosen', (name: string) => { if (name === 'random' || name in STYLES) resolve(name as StyleName | 'random'); });
          await page.setContent(html, { waitUntil: 'load' });
          await page.evaluate(() => document.addEventListener('click', (e) => {
            const name = (e.target as Element).closest<HTMLElement>('[data-style]')?.dataset.style;
            if (name) (window as unknown as { chosen(name: string): void }).chosen(name);
          }));
          await page.bringToFront();
        })().catch(reject);
      });
    } finally {
      clearTimeout(timer);
      await browser.close();
    }
  }
}
