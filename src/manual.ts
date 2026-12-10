// The layout of the documents that explain an app.
import type { Language } from './studio.js';

export interface Manual {
  title: string;
  author?: string | undefined;
  date: string;
  summary: string;
  usage: string[];
  screens: { title: string; text: string; picture: string; wide: boolean }[];
  components: { name: string; type: string; text: string }[];
  blocks: { title: string; text: string; picture: string }[];
  tests: { name: string; steps: string[] }[];
  sections: { title: string; text: string }[];
}

const WORDS = {
  en: { usage: 'How to use it', screens: 'What it looks like', components: 'Components', name: 'Name', type: 'Type', purpose: 'Purpose', blocks: 'How the blocks work', tests: 'Tests' },
  'zh-TW': { usage: '使用方式', screens: '畫面介紹', components: '使用的元件', name: '名稱', type: '類型', purpose: '用途', blocks: '積木說明', tests: '測試項目' },
} as const;

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const paragraphs = (s: string) => s.split(/\n+/).filter((p) => p.trim()).map((p) => `<p>${escape(p.trim())}</p>`).join('');

/** A complete page without anything from outside. Pictures are data addresses. */
export function manualHtml(m: Manual, language: Language): string {
  const words = WORDS[language];
  const part = (title: string, body: string, any: unknown[]) => (any.length ? `<section><h2>${escape(title)}</h2>${body}</section>` : '');
  return `<!DOCTYPE html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(m.title)}</title><style>
    @page{size:A4;margin:20mm 18mm 18mm}
    *{box-sizing:border-box}
    body{max-width:174mm;margin:0 auto;color:#1D1F23;font:11pt/1.65 'Segoe UI','Microsoft JhengHei','PingFang TC','Noto Sans TC',system-ui,sans-serif}
    @media screen{body{padding:12mm 5mm}}
    h1{margin:0;font-size:28pt;line-height:1.2}
    .by{margin:2mm 0 0;color:#5C6068}
    .summary{margin:7mm 0 0;padding-top:6mm;border-top:2px solid #1D1F23;font-size:12.5pt}
    h2{margin:11mm 0 4mm;font-size:17pt;break-after:avoid}
    h3{margin:0 0 1mm;font-size:12.5pt;break-after:avoid}
    p{margin:0 0 2.5mm;overflow-wrap:anywhere}
    ol{margin:0;padding-left:7mm}li{margin-bottom:1.5mm}
    .screens{display:grid;grid-template-columns:repeat(2,1fr);gap:8mm 9mm}
    figure{margin:0;break-inside:avoid}figure.wide{grid-column:1/-1}
    figure img{display:block;max-width:100%;margin-bottom:3mm;border:1px solid #B9BCC2}
    figure:not(.wide) img{max-height:115mm}figure.wide img{max-height:78mm}
    table{width:100%;border-collapse:collapse}th,td{padding:2mm 4mm 2mm 0;border-bottom:1px solid #D5D7DB;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{font-weight:600;border-color:#1D1F23}tr{break-inside:avoid}
    .block{margin-bottom:9mm;break-inside:avoid}.block img{display:block;max-width:100%;max-height:190mm;margin-top:3mm}
  </style></head><body>
  <header><h1>${escape(m.title)}</h1><p class="by">${[m.author, m.date].filter((s) => !!s).map((s) => escape(s!)).join(language === 'en' ? ', ' : '，')}</p><div class="summary">${paragraphs(m.summary)}</div></header>
  ${part(words.usage, `<ol>${m.usage.map((s) => `<li>${escape(s)}</li>`).join('')}</ol>`, m.usage)}
  ${part(words.screens, `<div class="screens">${m.screens.map((s) => `<figure${s.wide ? ' class="wide"' : ''}><img src="${s.picture}" alt=""><figcaption><h3>${escape(s.title)}</h3>${paragraphs(s.text)}</figcaption></figure>`).join('')}</div>`, m.screens)}
  ${part(words.components, `<table><thead><tr><th>${words.name}</th><th>${words.type}</th><th>${words.purpose}</th></tr></thead><tbody>${m.components.map((c) => `<tr><td>${escape(c.name)}</td><td>${escape(c.type)}</td><td>${escape(c.text)}</td></tr>`).join('')}</tbody></table>`, m.components)}
  ${part(words.blocks, m.blocks.map((b) => `<div class="block"><h3>${escape(b.title)}</h3>${paragraphs(b.text)}<img src="${b.picture}" alt=""></div>`).join(''), m.blocks)}
  ${part(words.tests, `<ol>${m.tests.map((t) => `<li><strong>${escape(t.name)}</strong><br>${escape(t.steps.join(language === 'en' ? '; ' : '、'))}</li>`).join('')}</ol>`, m.tests)}
  ${m.sections.map((s) => part(s.title, paragraphs(s.text), [s])).join('')}
  </body></html>`;
}
