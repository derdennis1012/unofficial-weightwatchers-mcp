// Records the hero demo (the stylised chat mock with invented data) as MP4, WebM, GIF and a poster.
//   npm run serve   (in another terminal)
//   node scripts/record-demo.mjs [--url http://127.0.0.1:4337/unofficial-weightwatchers-mcp/]
// Writes assets/demo/demo.{mp4,webm,gif} and assets/demo/demo-poster.png. Needs ffmpeg.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const i = process.argv.indexOf('--url');
const URL_ = i > 0 ? process.argv[i + 1] : 'http://127.0.0.1:4337/unofficial-weightwatchers-mcp/';
const OUT = new URL('../../assets/demo/', import.meta.url).pathname;
const TMP = new URL('../.demo-tmp/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });

const W = 1280;
const H = 800;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, recordVideo: { dir: TMP, size: { width: W, height: H } } });
const page = await ctx.newPage();
const t0 = Date.now();
// Hide the nav and put the demo at the top before it becomes visible, so the loop starts in frame.
await page.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => {
    const s = document.createElement('style');
    s.textContent = 'header[data-nav]{display:none!important} html{scroll-behavior:auto!important} [data-reveal]{animation:none!important}';
    document.head.append(s);
    const demo = document.querySelector('#demo');
    const tag = document.createElement('p');
    tag.textContent = 'Stylised mock with invented data, not a real client';
    tag.className = 'absolute right-5 bottom-3 text-[12.5px] font-medium text-muted';
    demo.style.paddingBottom = '40px';
    demo.append(tag);
    window.scrollTo(0, demo.getBoundingClientRect().top + scrollY - 20);
  });
});
await page.goto(URL_, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-user].is-pending');
const start = (Date.now() - t0) / 1000;
const b = await page.locator('#demo').boundingBox();
const crop = { w: Math.floor(b.width / 2) * 2, h: Math.floor(Math.min(b.height, H - b.y) / 2) * 2, x: Math.round(b.x), y: Math.round(b.y) };
await page.waitForTimeout(15500);
await ctx.close();
await browser.close();

const webm = fs.readdirSync(TMP).find((f) => f.endsWith('.webm'));
const src = `${TMP}${webm}`;
const vf = `crop=${crop.w}:${crop.h}:${crop.x}:${crop.y}`;
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
const SS = String((start + 0.35).toFixed(2)); // skip the reset transition from the finished markup
const LEN = '14.4';
ff('-ss', SS, '-i', src, '-t', LEN, '-vf', `${vf},scale=1100:-2`, '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', `${OUT}demo.mp4`);
ff('-ss', SS, '-i', src, '-t', LEN, '-vf', `${vf},scale=1100:-2`, '-c:v', 'libvpx-vp9', '-crf', '36', '-b:v', '0', '-an', `${OUT}demo.webm`);
const gifVf = `${vf},fps=12,scale=760:-2:flags=lanczos`;
ff('-ss', SS, '-i', src, '-t', LEN, '-vf', `${gifVf},split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, '-loop', '0', `${OUT}demo.gif`);
// poster: the finished state, shown for reduced motion and while the video loads
ff('-sseof', '-0.4', '-i', `${OUT}demo.mp4`, '-frames:v', '1', '-update', '1', `${OUT}demo-poster.png`);
fs.rmSync(TMP, { recursive: true, force: true });
for (const f of ['demo.mp4', 'demo.webm', 'demo.gif', 'demo-poster.png']) console.log(f, (fs.statSync(OUT + f).size / 1024).toFixed(0), 'KB');
