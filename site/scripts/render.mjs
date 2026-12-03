// Renders the raster assets with Playwright. Not part of the CI build; run it after visual
// changes and commit the results.
//   npm run build && npm run serve      (in another shell)
//   node scripts/render.mjs [brand] [screens]
//
// brand    favicon-32.png, apple-touch-icon.png, og.png (site/public), assets/brand/icon-512.png,
//          social-preview.png (1280x640) and og-image.png (1200x630)
// screens  assets/screenshots/*.png at 2x:
//            cli-day.png, cli-tracked.png, cli-recipe.png, cli.png   real `ww` output on invented
//              data (src/data/cli.json, produced by scripts/demo/cli-demo.mjs; no account, no network)
//            mcp-chat.png      the hero demo, labelled as a stylised mock
//            recipe-points.png the recipe matcher, tool-coverage.png the tool index
//
// Everything shows invented data from scripts/demo/data.mjs.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { markInner, COLORS } from './brand.mjs';
import { highlightSh, highlightOut } from './build.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REPO = path.resolve(ROOT, '..');
const PUB = path.join(ROOT, 'public');
const BRAND = path.join(REPO, 'assets/brand');
const SHOTS = path.join(REPO, 'assets/screenshots');
const SITE = process.env.SITE_URL ?? 'http://127.0.0.1:4337/unofficial-weightwatchers-mcp/';
const CSS = SITE + 'site.css';
const TOOLS = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/tools.json'), 'utf8'));
const CLI = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/cli.json'), 'utf8'));

const want = new Set(process.argv.slice(2));
if (!want.size) ['brand', 'screens'].forEach((w) => want.add(w));
for (const d of [BRAND, SHOTS, PUB]) fs.mkdirSync(d, { recursive: true });

const doc = (body, { bg = COLORS.paper } = {}) => `<!doctype html><html class="js"><head><meta charset="utf-8">
<link rel="stylesheet" href="${CSS}"><style>html,body{margin:0;background:${bg}}</style></head><body>${body}</body></html>`;

const browser = await chromium.launch();
const rel = (f) => path.relative(REPO, f);

async function shoot(html, { width, height, file, scale = 1 }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width, height }, omitBackground: true });
  await page.close();
  console.log('  ' + rel(file));
}

/** Pieces of the finished hero, taken from the built page so the rasters match the site. */
async function heroParts() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(SITE + '?demo=final', { waitUntil: 'networkidle' });
  const parts = await page.evaluate(() => ({
    recipe: document.querySelector('[data-recipe]').outerHTML,
    today: document.querySelector('[data-recipe]').parentElement.nextElementSibling.outerHTML,
  }));
  await page.close();
  return parts;
}

/* ------------------------------------------------------------------ brand rasters */
const iconSvg = (size, { pad = 0 } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${32 + pad * 2} ${32 + pad * 2}" width="${size}" height="${size}" style="display:block">${pad ? `<rect x="${-pad}" y="${-pad}" width="${32 + pad * 2}" height="${32 + pad * 2}" fill="${COLORS.deep}"/>` : ''}${markInner()}</svg>`;

function socialHtml(w, h, parts) {
  return doc(`
  <div style="width:${w}px;height:${h}px" class="relative overflow-hidden bg-paper">
    <div class="absolute inset-y-0 left-0 flex flex-col justify-between py-[58px] pl-[64px]" style="width:${Math.round(w * 0.5)}px">
      <div class="flex items-center gap-3.5">${iconSvg(44)}<span class="text-[25px] tracking-[-0.01em]"><span class="text-muted">unofficial</span> <span class="font-semibold">WeightWatchers MCP</span></span></div>
      <div>
        <h1 class="display text-[60px]">Your WeightWatchers diary, kept by your AI assistant.</h1>
        <p class="mt-6 text-[21px] leading-snug text-ink-2">Points, diary and recipes from Claude, Cursor, VS Code or the terminal.</p>
      </div>
      <p class="text-[16px] text-muted">MCP server · CLI · Node library · HTTP API · ${TOOLS.totals.all} tools · MIT · unofficial</p>
    </div>
    <div class="stage absolute top-[44px] p-6" style="left:${Math.round(w * 0.5) + 20}px;right:44px;bottom:44px">
      <div class="social-stack flex flex-col gap-4">${parts.recipe}${parts.today}</div>
      <style>.social-stack .empty{display:none}.social-stack *{transition:none!important}.social-stack .card{box-shadow:none}.social-stack ol li:nth-child(n+4){display:none}.social-stack ol{margin-top:14px}</style>
    </div>
  </div>`);
}

if (want.has('brand')) {
  console.log('brand');
  const parts = await heroParts();
  await shoot(doc(iconSvg(32), { bg: 'transparent' }), { width: 32, height: 32, file: path.join(PUB, 'favicon-32.png') });
  await shoot(doc(iconSvg(180, { pad: 4 })), { width: 180, height: 180, file: path.join(PUB, 'apple-touch-icon.png') });
  await shoot(doc(iconSvg(512, { pad: 4 })), { width: 512, height: 512, file: path.join(BRAND, 'icon-512.png') });
  await shoot(socialHtml(1280, 640, parts), { width: 1280, height: 640, file: path.join(BRAND, 'social-preview.png') });
  await shoot(socialHtml(1200, 630, parts), { width: 1200, height: 630, file: path.join(PUB, 'og.png') });
  fs.copyFileSync(path.join(PUB, 'og.png'), path.join(BRAND, 'og-image.png'));
  console.log('  ' + rel(path.join(BRAND, 'og-image.png')));
}

/* ------------------------------------------------------------------ screenshots */
const PAD = 40;

async function siteShot(selector, file, { width = 1320, label } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 1000 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  await page.goto(SITE + '?demo=final', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: 'header[data-nav]{display:none!important} #demo + div{visibility:hidden}' });
  if (label) {
    await page.evaluate(([sel, text]) => {
      const el = document.querySelector(sel);
      const tag = document.createElement('p');
      tag.textContent = text;
      tag.className = 'absolute right-4 bottom-3 text-[12.5px] font-medium text-muted';
      el.style.paddingBottom = '44px';
      el.append(tag);
    }, [selector, label]);
  }
  await page.waitForTimeout(300);
  const el = page.locator(selector);
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  const sy = await page.evaluate(() => window.scrollY);
  await page.screenshot({ path: file, fullPage: true, clip: { x: box.x - PAD, y: box.y + sy - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 } });
  await page.close();
  console.log('  ' + rel(file));
}

const session = (s) => `${highlightSh(`$ ${s.cmd}`)}\n${highlightOut(s.out)}`;
const terminal = (title, body, width) =>
  doc(`<div id="frame" class="inline-block" style="padding:${PAD}px">
    <div class="term" style="width:${width}px"><div class="term-bar"><i></i><i></i><i></i><span>${title}</span></div>
    <pre class="code px-6 py-5 text-[13.5px] whitespace-pre">${body}</pre></div></div>`);

async function termShot(title, body, file, width = 760) {
  const pg = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
  await pg.setContent(terminal(title, body, width), { waitUntil: 'load' });
  await pg.evaluate(() => document.fonts.ready);
  await pg.locator('#frame').screenshot({ path: file });
  await pg.close();
  console.log('  ' + rel(file));
}

if (want.has('screens')) {
  console.log('screens');
  await termShot('ww', session(CLI.day), path.join(SHOTS, 'cli-day.png'));
  await termShot('ww', session(CLI.tracked), path.join(SHOTS, 'cli-tracked.png'));
  await termShot('node', session(CLI.recipe), path.join(SHOTS, 'cli-recipe.png'));
  await termShot('ww', `${session(CLI.day)}\n\n${session(CLI.tracked)}`, path.join(SHOTS, 'cli.png'));
  await siteShot('#demo', path.join(SHOTS, 'mcp-chat.png'), { label: 'Stylised mock with invented data, not a real client' });
  await siteShot('[data-matcher]', path.join(SHOTS, 'recipe-points.png'), { width: 1100 });
  await siteShot('[data-tools]', path.join(SHOTS, 'tool-coverage.png'), { width: 1320 });
}

await browser.close();
