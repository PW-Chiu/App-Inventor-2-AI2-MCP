// Draws assets/icon.png from assets/icon.svg. Usage: npm run build && node scripts/draw-icon.mjs
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { findChrome } from '../dist/browser.js';

const file = (name) => new URL(`../assets/${name}`, import.meta.url);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? await findChrome() });
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
await page.setContent(`<style>*{margin:0}svg{display:block;width:512px;height:512px}</style>${fs.readFileSync(file('icon.svg'), 'utf8')}`);
fs.writeFileSync(file('icon.png'), await page.screenshot({ omitBackground: true }));
await browser.close();
