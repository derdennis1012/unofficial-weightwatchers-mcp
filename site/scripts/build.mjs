// Builds the static site into site/dist.
//   node scripts/build.mjs           one build
//   node scripts/build.mjs --watch   rebuild on changes in src/, public/ and scripts/
//
// No bundler: HTML is assembled from src/*.html with generated fragments, CSS is compiled with the
// Tailwind CLI, JS is copied as a plain ES module. Data comes from two committed files:
//   src/data/tools.json   the MCP tools with their annotations   (npm run sync-tools)
//   src/data/cli.json     real `ww` output on invented data       (node scripts/demo/cli-demo.mjs --write)
//
// Placeholders in the HTML:  {{VAR}}   <!--@fragment-->   <!--@logo:<id>:<classes>-->

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { markInner, markSvg } from './brand.mjs';
import { logo, LOGOS } from './logos.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = path.join(ROOT, 'src');
const PUB = path.join(ROOT, 'public');
const DIST = path.join(ROOT, 'dist');

export const BASE = '/';
export const SITE_URL = 'https://ww-mcp.qadsoft.dev/';
export const REPO = 'https://github.com/derdennis1012/unofficial-weightwatchers-mcp';
const DOCS = `${REPO}/blob/main/docs/`;
const SF_REPO = 'https://github.com/derdennis1012/unofficial-samsung-food-mcp';
const SF_SITE = 'https://samsung-food-mcp.qadsoft.dev/';
const MCPB = `${REPO}/releases/latest/download/unofficial-weightwatchers-mcp.mcpb`;

const RYBBIT_SITE_ID = 12;

/** Reach measurement (self-hosted Rybbit, no cookies). Loads only on the production host and never when
 *  the visitor sends Do Not Track / Global Privacy Control or has switched it off in the footer. The first
 *  block keeps Rybbit from storing a visitor id on the device. The path must match the CSP (nginx). */
const rybbitSnippet = () => `<script>
    (function () {
      try {
        var o = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k) {
          if (typeof k === 'string' && /-visitor-id$/.test(k)) throw new DOMException('blocked', 'SecurityError');
          return o.apply(this, arguments);
        };
        localStorage.removeItem('rybbit-visitor-id');
      } catch (e) {}
      if (location.hostname !== '${new URL(SITE_URL).hostname}') return;
      var off = false;
      try { off = localStorage.getItem('disable-rybbit') === 'true'; } catch (e) {}
      if (off || navigator.globalPrivacyControl || navigator.doNotTrack === '1') { window.__RYBBIT_OPTOUT__ = true; return; }
      var s = document.createElement('script');
      s.src = 'https://t.qadsoft.dev/api/script.js?siteId=${RYBBIT_SITE_ID}';
      s.defer = true;
      document.head.appendChild(s);
    })();
  </script>`;

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ------------------------------------------------------------------ syntax colouring */
// One pass with a combined pattern, so tokens never nest.
const JS_KEYWORDS = 'import|from|const|let|await|new|async|function|for|of|return|if|else';
export function highlightJs(code) {
  const re = new RegExp(`(\\/\\/[^\\n]*)|('(?:[^'\\\\\\n]|\\\\.)*'|\`[^\`]*\`|"(?:[^"\\\\\\n]|\\\\.)*")|\\b(${JS_KEYWORDS})\\b|\\b(\\d+(?:\\.\\d+)?)\\b|([A-Za-z_$][\\w$]*)(?=\\()`, 'g');
  let out = '';
  let last = 0;
  for (const m of code.matchAll(re)) {
    out += esc(code.slice(last, m.index));
    const [t, comment, str, kw, num, fn] = m;
    if (comment) out += `<span class="tok-c">${esc(t)}</span>`;
    else if (str) out += `<span class="tok-s">${esc(t)}</span>`;
    else if (kw) out += `<span class="tok-k">${esc(t)}</span>`;
    else if (num) out += `<span class="tok-n">${esc(t)}</span>`;
    else if (fn) out += `<span class="tok-f">${esc(t)}</span>`;
    last = m.index + t.length;
  }
  return out + esc(code.slice(last));
}

export function highlightJson(code) {
  return esc(code)
    .replace(/(&quot;[^&]*?&quot;)(\s*:)/g, '<span class="tok-k">$1</span>$2')
    .replace(/(:\s*)(&quot;[^&]*?&quot;)/g, '$1<span class="tok-s">$2</span>')
    .replace(/(:\s*|\[\s*|,\s*)(-?\d+(?:\.\d+)?)/g, '$1<span class="tok-n">$2</span>');
}

/** Shell line: prompt, command, flags, quoted strings. */
export function highlightSh(line) {
  return esc(line)
    .replace(/^(\$ )(\S+)/, '<span class="tok-p">$1</span><span class="tok-f">$2</span>')
    .replace(/(\s)(--?[\w-]+)/g, '$1<span class="tok-k">$2</span>')
    .replace(/(&quot;[^&]*?&quot;)/g, '<span class="tok-s">$1</span>');
}

/** Output of `ww`: dim IDs, light up the points. */
export function highlightOut(text) {
  return esc(text)
    .split('\n')
    .map((l) =>
      l
        .replace(/(\[[A-Z]+\/[\w-]+\])/g, '<span class="tok-p">$1</span>')
        .replace(/\b(\d+) P\b/g, '<span class="tok-n">$1 P</span>')
        .replace(/^(\s{2}(?:morning|midday|evening|anytime))$/, '<span class="tok-k">$1</span>')
        .replace(/(Points today\s+)(\d+ of \d+)/, '$1<span class="tok-n">$2</span>')
        .replace(/(remaining: )(\d+)/g, '$1<span class="tok-s">$2</span>')
        .replace(/(→ )(.+)$/, '$1<span class="tok-k">$2</span>')
    )
    .join('\n');
}

const session = (s) => `${highlightSh(`$ ${s.cmd}`)}\n${highlightOut(s.out)}`;

/* ------------------------------------------------------------------ tools */
const KIND_LABEL = { read: 'read-only', write: 'write', destructive: 'destructive' };
const SHORT_AREA = { 'Own recipes and WW recipes': 'Recipes', 'Weight (read only)': 'Weight', 'Account and login': 'Account', 'Raw API access': 'Raw API', 'Food and points': 'Food and points' };

function toolsIndex(data) {
  return data.areas
    .map((a) => {
      const chips = a.tools
        .map((t) => `<li><span class="tool" data-kind="${t.kind}" title="${esc(`${KIND_LABEL[t.kind]}: ${t.summary}`)}"><span class="kind-dot" aria-hidden="true"></span>${esc(t.name.replace(/^ww_/, ''))}<span class="sr-only"> (${KIND_LABEL[t.kind]})</span></span></li>`)
        .join('');
      return `<div class="tool-row" data-reveal-row>
        <h3 class="tool-area">${esc(SHORT_AREA[a.label] ?? a.label)} <span class="tool-count">${a.tools.length}</span></h3>
        <ul class="tool-list" aria-label="${esc(a.label)}">${chips}</ul>
      </div>`;
    })
    .join('\n      ');
}

function toolsBar({ totals }) {
  return ['read', 'write', 'destructive']
    .map((k) => `<span class="bar-seg" data-kind="${k}" style="--share:${((totals[k] / totals.all) * 100).toFixed(3)}%"></span>`)
    .join('');
}

/* ------------------------------------------------------------------ FAQ */
// Shortened from docs/faq.md. Rendered as <details> and as FAQPage JSON-LD.
export const FAQ = [
  ['Is this an official WeightWatchers API?', 'No. WeightWatchers has no public API. This is an independent open source project, not affiliated with, endorsed by or supported by WW International, Inc. It uses the private API behind the WW apps with your own sign-in.'],
  ['Can my WeightWatchers account get restricted?', 'Possibly. Using the private API may violate the WeightWatchers Terms of Service, and WW could restrict an account for it. Use it at your own risk, not on an account you cannot afford to lose, and not for bulk or commercial access.'],
  ['Where does my data go?', 'From your computer to WeightWatchers (auth.weightwatchers.<region>, cmx.weightwatchers.<region>, api.ww.com) and nowhere else. There is no server run by this project and no telemetry. Tool results such as points, diary entries and weight go to your AI client and from there to its model provider.'],
  ['Where is my password stored?', 'Nowhere by default. It is sent to WeightWatchers to sign in and then dropped; only a session token is kept in ~/.weightwatchers/auth.json (mode 600). For unattended renewal you can opt into the system credential store with ww login --save-password, or set WW_EMAIL and WW_PASSWORD on a server.'],
  ['Does the assistant estimate points?', 'It should not, and the tools tell it so. For a recipe it searches each ingredient in the WW food database and saves the recipe in your account with ww_create_my_recipe, so WeightWatchers computes the points itself. ww_calculate_points uses the WW formula for raw nutrition values.'],
  ['Does it work outside Germany?', 'Only region de (weightwatchers.de) is tested. Other WW markets (com, co.uk, fr, nl, be, ch, com.au, ca) are accepted with WW_REGION and are experimental. Sign-in needs an e-mail and password; social logins are not supported.'],
  ['Can I call it from a web page?', 'Not directly. The WW API sends no CORS headers, so a browser cannot call it. Use the library on a backend, or run ww serve on your machine and call its local HTTP API.'],
  ['Is it medical advice?', 'No. It moves numbers between your WW account and your assistant. Decisions about food, weight and health belong with you and the people who treat you.'],
];

const faqHtml = () =>
  FAQ.map(([q, a]) => `<details class="faq group"><summary><span>${esc(q)}</span><span class="faq-icon" aria-hidden="true"></span></summary><p>${esc(a)}</p></details>`).join('\n        ');

const jsonLd = (totals) => {
  const app = {
    '@type': 'SoftwareApplication',
    name: 'Unofficial WeightWatchers MCP',
    alternateName: ['WeightWatchers MCP server', 'WW MCP', 'ww CLI'],
    description: `Unofficial MCP server, CLI, Node.js library and local HTTP API for WeightWatchers (WW): daily points, food diary, recipes with WW-computed points and ${totals.all} tools for Claude, Cursor, VS Code and the terminal.`,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'macOS, Linux, Windows (Node.js 20 or newer)',
    url: SITE_URL,
    downloadUrl: 'https://www.npmjs.com/package/unofficial-weightwatchers-mcp',
    codeRepository: REPO,
    license: 'https://opensource.org/licenses/MIT',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author: { '@type': 'Person', name: 'Dennis Bölling', url: 'https://github.com/derdennis1012' },
  };
  const faq = { '@type': 'FAQPage', mainEntity: FAQ.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })) };
  return `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [app, faq] }).replace(/</g, '\\u003c')}</script>`;
};

/* ------------------------------------------------------------------ code samples */
export const SNIPPETS = {
  'mcp-cmd': '$ claude mcp add weightwatchers -- npx -y unofficial-weightwatchers-mcp',
  'mcp-json': JSON.stringify({ mcpServers: { weightwatchers: { command: 'npx', args: ['-y', 'unofficial-weightwatchers-mcp'] } } }, null, 2).replace(/\[\n\s+("-y"),\n\s+(".+")\n\s+\]/, '[$1, $2]'),
  login: '$ npx --package unofficial-weightwatchers-mcp ww login',
  http: [
    '$ ww serve --read-only',
    '',
    '$ curl -H "Authorization: Bearer $WW_API_KEY" \\',
    '    http://127.0.0.1:8787/v1/day/2026-12-03',
  ].join('\n'),
  // Envelope of `ww serve` (docs/http-api.md), trimmed: nutrition, weight and `text` are left out.
  'http-out': JSON.stringify({ ok: true, data: { date: '2026-12-03', points: { used: 21, target: 30, remaining: 9, weeklyAllowanceRemaining: 12 } } }, null, 2),
};

/* ------------------------------------------------------------------ build */
const FONTS = [
  ['@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2', 'mona-sans.woff2'],
  ['@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2', 'geist-mono-400.woff2'],
  ['@fontsource/geist-mono/files/geist-mono-latin-500-normal.woff2', 'geist-mono-500.woff2'],
];

export function build() {
  const t0 = Date.now();
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  fs.cpSync(PUB, DIST, { recursive: true });
  fs.writeFileSync(path.join(DIST, 'favicon.svg'), markSvg());
  fs.mkdirSync(path.join(DIST, 'fonts'), { recursive: true });
  for (const [from, to] of FONTS) fs.copyFileSync(path.join(ROOT, 'node_modules', from), path.join(DIST, 'fonts', to));
  for (const f of fs.readdirSync(SRC)) if (f.endsWith('.js')) fs.copyFileSync(path.join(SRC, f), path.join(DIST, f));

  const tools = JSON.parse(fs.readFileSync(path.join(SRC, 'data/tools.json'), 'utf8'));
  const cli = JSON.parse(fs.readFileSync(path.join(SRC, 'data/cli.json'), 'utf8'));
  const { totals } = tools;
  const vars = { SITE_URL, BASE, REPO, DOCS, SF_REPO, SF_SITE, MCPB, BUILD: Date.now().toString(36), TOTAL: totals.all, READ: totals.read, WRITE: totals.write, DESTRUCTIVE: totals.destructive };
  const fragments = {
    mark: markInner(),
    rybbit: rybbitSnippet(),
    'tools-index': toolsIndex(tools),
    'tools-bar': toolsBar(tools),
    'cli-day': session(cli.day),
    'cli-tracked': session(cli.tracked),
    'cli-recipe': session(cli.recipe),
    'code-example': highlightJs(cli.example.code),
    'mcp-cmd': highlightSh(SNIPPETS['mcp-cmd']),
    'mcp-json': highlightJson(SNIPPETS['mcp-json']),
    login: highlightSh(SNIPPETS.login),
    http: SNIPPETS.http.split('\n').map(highlightSh).join('\n'),
    'http-out': highlightJson(SNIPPETS['http-out']),
    faq: faqHtml(),
    jsonld: jsonLd(totals),
  };
  for (const page of ['index.html', '404.html']) {
    let html = fs.readFileSync(path.join(SRC, page), 'utf8');
    html = html.replace(/<!--@logo:([\w]+):([^>]*?)-->/g, (m, id, cls) => {
      if (!LOGOS[id]) throw new Error(`unknown logo ${id}`);
      return logo(id, cls.trim());
    });
    html = html.replace(/<!--@([\w-]+)-->/g, (m, k) => fragments[k] ?? m);
    html = html.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
    const left = html.match(/\{\{\w+\}\}|<!--@[\w:-]+/);
    if (left) throw new Error(`${page}: unresolved placeholder ${left[0]}`);
    fs.writeFileSync(path.join(DIST, page), html);
  }

  const tw = path.join(ROOT, 'node_modules/.bin/tailwindcss');
  execFileSync(tw, ['-i', path.join(SRC, 'styles.css'), '-o', path.join(DIST, 'site.css'), '--minify'], { stdio: ['ignore', 'ignore', 'inherit'], cwd: ROOT });
  fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
  console.log(`built site/dist in ${Date.now() - t0} ms (${totals.all} tools)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  build();
  if (process.argv.includes('--watch')) {
    let timer;
    const again = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          build();
        } catch (e) {
          console.error(e.message);
        }
      }, 120);
    };
    for (const d of [SRC, PUB, path.join(ROOT, 'scripts')]) fs.watch(d, { recursive: true }, again);
    console.log('watching src/, public/ and scripts/ …');
  }
}
