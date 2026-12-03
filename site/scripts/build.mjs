// Builds the static site into site/dist.
//   node scripts/build.mjs           one build
//   node scripts/build.mjs --watch   rebuild on changes in src/, public/ and scripts/
//
// No bundler: HTML is assembled from src/*.html with generated fragments, CSS is compiled with the
// Tailwind CLI, JS is copied as a plain ES module. Data comes from two committed files:
//   src/data/tools.json   the MCP tools with their annotations   (npm run sync-tools)
//   src/data/cli.json     real `ww` output on invented data       (node scripts/demo/cli-demo.mjs --write)
//
// Pages: the start page from src/index.html, the reference pages from docs/*.md and the tool data
// (scripts/pages.mjs), 404, sitemap.xml with lastmod from git, robots.txt and llms.txt.
//
// Placeholders in the HTML:  {{VAR}}   <!--@fragment-->   <!--@logo:<id>:<classes>-->

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { markInner, markSvg } from './brand.mjs';
import { logo, LOGOS } from './logos.mjs';
import { esc, highlightJs, highlightJson, highlightSh, highlightOut } from './highlight.mjs';
import { BASE, SITE_URL, SITE_NAME, REPO, DOCS, NPM, SF_REPO, SF_SITE, MCPB, APP_ID, PERSON, abs, head, header, footer, page, crumbs } from './layout.mjs';
import { referencePages, faqItem } from './pages.mjs';
import { FAQ } from './faq.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REPO_ROOT = path.join(ROOT, '..');
const SRC = path.join(ROOT, 'src');
const PUB = path.join(ROOT, 'public');
const DIST = path.join(ROOT, 'dist');

export { BASE, SITE_URL, REPO };

export { esc, highlightJs, highlightJson, highlightSh, highlightOut };

const session = (s) => `${highlightSh(`$ ${s.cmd}`)}\n${highlightOut(s.out)}`;

/* ------------------------------------------------------------------ tools */
const KIND_LABEL = { read: 'read-only', write: 'write', destructive: 'destructive' };
const SHORT_AREA = { 'Own recipes and WW recipes': 'Recipes', 'Weight (read only)': 'Weight', 'Account and login': 'Account', 'Raw API access': 'Raw API', 'Food and points': 'Food and points' };

function toolsIndex(data) {
  return data.areas
    .map((a) => {
      const chips = a.tools
        .map((t) => `<li><a class="tool" href="/tools/#${t.name}" data-kind="${t.kind}" title="${esc(`${KIND_LABEL[t.kind]}: ${t.summary}`)}"><span class="kind-dot" aria-hidden="true"></span>${esc(t.name.replace(/^ww_/, ''))}<span class="sr-only"> (${KIND_LABEL[t.kind]})</span></a></li>`)
        .join('');
      return `<div class="tool-row" data-reveal-row>
        <h3 class="tool-area"><a href="/tools/#${a.id}">${esc(SHORT_AREA[a.label] ?? a.label)}</a> <span class="tool-count">${a.tools.length}</span></h3>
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

/* ------------------------------------------------------------------ home page meta */
const HOME = {
  path: '/',
  title: 'WeightWatchers MCP server for Claude, Cursor and VS Code (unofficial)',
  ogTitle: 'Your WeightWatchers diary, kept by your AI assistant (unofficial)',
  description: 'Unofficial WeightWatchers MCP server, CLI, Node.js library and local HTTP API. Ask Claude or Cursor for your WW points, save recipes so WW computes the points, track meals.',
};

const homeLd = (totals, date) => {
  const app = {
    '@type': 'SoftwareApplication',
    '@id': APP_ID,
    name: SITE_NAME,
    alternateName: ['WeightWatchers MCP server', 'WW MCP', 'ww CLI', 'unofficial-weightwatchers-mcp'],
    description: `Unofficial MCP server, CLI, Node.js library and local HTTP API for WeightWatchers (WW): daily points, food diary, recipes with WW-computed points and ${totals.all} tools for Claude, Cursor, VS Code and the terminal.`,
    applicationCategory: 'DeveloperApplication',
    applicationSubCategory: 'MCP server',
    operatingSystem: 'macOS, Linux, Windows (Node.js 20 or newer)',
    url: SITE_URL,
    downloadUrl: NPM,
    installUrl: abs('/setup/'),
    softwareHelp: abs('/setup/'),
    featureList: ['Daily points and weekly allowance', 'Food diary: track, untrack, copy', 'Food search and points calculation', 'Recipes saved so WeightWatchers computes the points', 'Own foods, saved meals, favorites', 'Water, activity and weight', `${totals.all} MCP tools with read/write/destructive annotations`, 'Local REST API with OpenAPI 3.1 and MCP over HTTP'],
    license: 'https://opensource.org/licenses/MIT',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author: PERSON,
    publisher: { '@id': 'https://qadsoft.dev/#org' },
    dateModified: date,
  };
  const code = {
    '@type': 'SoftwareSourceCode',
    '@id': `${SITE_URL}#source`,
    name: 'unofficial-weightwatchers-mcp',
    codeRepository: REPO,
    programmingLanguage: 'JavaScript',
    runtimePlatform: 'Node.js 20',
    license: 'https://opensource.org/licenses/MIT',
    author: PERSON,
    targetProduct: { '@id': APP_ID },
  };
  const webpage = { '@type': 'WebPage', '@id': `${SITE_URL}#webpage`, url: SITE_URL, name: HOME.title, description: HOME.description, isPartOf: { '@id': `${SITE_URL}#website` }, about: { '@id': APP_ID }, dateModified: date, inLanguage: 'en' };
  return [app, code, webpage];
};

/* ------------------------------------------------------------------ build */
const FONTS = [
  // Mona Sans comes pre-subset from public/fonts (scripts/subset-font.sh).
  ['@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2', 'geist-mono-400.woff2'],
  ['@fontsource/geist-mono/files/geist-mono-latin-500-normal.woff2', 'geist-mono-500.woff2'],
];

/** Last commit date (YYYY-MM-DD) of the given repository paths; today if git is not available. */
function lastmod(paths) {
  try {
    const d = execFileSync('git', ['log', '-1', '--format=%cs', '--', ...paths], { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (d) return d;
  } catch {}
  return new Date().toISOString().slice(0, 10);
}

const write = (rel, html) => {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
};

function fill(html, vars, fragments, name) {
  html = html.replace(/<!--@logo:([\w]+):([^>]*?)-->/g, (m, id, cls) => {
    if (!LOGOS[id]) throw new Error(`unknown logo ${id}`);
    return logo(id, cls.trim());
  });
  html = html.replace(/<!--@([\w-]+)-->/g, (m, k) => fragments[k] ?? m);
  html = html.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  const left = html.match(/\{\{\w+\}\}|<!--@[\w:-]+/);
  if (left) throw new Error(`${name}: unresolved placeholder ${left[0]}`);
  return html;
}

/** Every internal link and #anchor in dist must resolve. Fails the build otherwise. */
function checkLinks() {
  const files = fs.readdirSync(DIST, { recursive: true }).filter((f) => f.endsWith('.html'));
  const ids = new Map();
  for (const f of files) {
    const html = fs.readFileSync(path.join(DIST, f), 'utf8');
    ids.set('/' + f.replace(/index\.html$/, ''), new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  }
  const bad = [];
  for (const f of files) {
    if (f === '404.html') continue;
    const here = '/' + f.replace(/index\.html$/, '');
    const html = fs.readFileSync(path.join(DIST, f), 'utf8');
    for (const [, href] of html.matchAll(/\shref="([^"]+)"/g)) {
      if (/^(https?:|mailto:)/.test(href)) continue;
      const [p, hash] = href.split('#');
      const target = p === '' ? here : p;
      if (/\.(css|js|svg|png|woff2|txt|xml)(\?|$)/.test(target)) {
        if (!fs.existsSync(path.join(DIST, target.split('?')[0]))) bad.push(`${here}: ${href}`);
        continue;
      }
      if (!ids.has(target)) bad.push(`${here}: ${href} (no page)`);
      else if (hash && !ids.get(target).has(hash)) bad.push(`${here}: ${href} (no anchor)`);
    }
  }
  if (bad.length) throw new Error(`broken internal links:\n  ${bad.join('\n  ')}`);
  return files.length;
}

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
  const BUILD = Date.now().toString(36);
  const vars = { SITE_URL, BASE, REPO, DOCS, NPM, SF_REPO, SF_SITE, MCPB, BUILD, TOTAL: totals.all, READ: totals.read, WRITE: totals.write, DESTRUCTIVE: totals.destructive };
  const homeDate = lastmod(['site/src/index.html', 'site/scripts/build.mjs', 'site/src/data']);
  const fragments = {
    head: head({ ...HOME, build: BUILD, ld: homeLd(totals, homeDate) }),
    header: header('/'),
    footer: footer(),
    mark: markInner(),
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
    faq: FAQ.filter((f) => f.home).map((f) => faqItem(f)).join('\n        '),
  };
  write('index.html', fill(fs.readFileSync(path.join(SRC, 'index.html'), 'utf8'), vars, fragments, 'index.html'));

  const sitemap = [{ loc: SITE_URL, lastmod: homeDate, priority: '1.0' }];
  for (const p of referencePages({ root: REPO_ROOT, tools })) {
    const date = lastmod(p.sources.map((s) => (s.startsWith('site/') ? s : s)));
    const html = page({ path: p.path, build: BUILD, title: p.title, ogTitle: p.ogTitle, description: p.description, ld: p.ld(date), body: p.body });
    write(path.join(p.path, 'index.html'), fill(html, vars, fragments, p.path));
    sitemap.push({ loc: abs(p.path), lastmod: date, priority: p.path.split('/').length > 3 ? '0.6' : '0.8' });
  }

  // 404: same frame, not indexed, points to the pages people look for.
  const notFound = page({
    path: '/404',
    build: BUILD,
    noindex: true,
    title: `Not found · ${SITE_NAME}`,
    description: 'This address does not exist on the unofficial WeightWatchers MCP site.',
    body: `<div class="wrap grid min-h-[62vh] content-center py-20 sm:py-28">
  <p class="font-mono text-[13px] text-muted">404</p>
  <h1 class="display mt-4 max-w-[16ch] text-[44px] sm:text-[72px]">Nothing tracked at this address.</h1>
  <p class="lede mt-6 max-w-[52ch]">The link may have moved or has a typo. These are the pages people usually look for:</p>
  <ul class="next-list mt-8 max-w-[760px]">
    <li><a href="/setup/" data-track="setup_clicked"><span class="t">Setup</span><span class="s">Sign in once and connect Claude, Cursor or VS Code.</span>${'<svg class="arr size-5 flex-none" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9m-4-4 4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'}</a></li>
    <li><a href="/tools/"><span class="t">All MCP tools</span><span class="s">Every tool with parameters and examples.</span>${'<svg class="arr size-5 flex-none" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9m-4-4 4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'}</a></li>
    <li><a href="/"><span class="t">Start page</span><span class="s">What the project does, in one screen.</span>${'<svg class="arr size-5 flex-none" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9m-4-4 4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'}</a></li>
  </ul>
</div>`,
  });
  write('404.html', fill(notFound, vars, fragments, '404.html'));

  // sitemap, robots, llms.txt
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod><priority>${u.priority}</priority></url>`).join('\n')}
</urlset>
`);
  write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}sitemap.xml\n`);
  write('llms.txt', llmsTxt(totals));

  const tw = path.join(ROOT, 'node_modules/.bin/tailwindcss');
  execFileSync(tw, ['-i', path.join(SRC, 'styles.css'), '-o', path.join(DIST, 'site.css'), '--minify'], { stdio: ['ignore', 'ignore', 'inherit'], cwd: ROOT });
  fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
  const n = checkLinks();
  console.log(`built site/dist in ${Date.now() - t0} ms (${n} pages, ${totals.all} tools, internal links ok)`);
}

const llmsTxt = (totals) => `# Unofficial WeightWatchers MCP

> Unofficial, open source (MIT) MCP server, CLI (\`ww\`), Node.js library and local HTTP API for WeightWatchers (WW). It lets AI assistants such as Claude Desktop, Claude Code, Cursor, VS Code (Copilot agent mode) and Codex read a member's daily points, food diary and weight, search foods, save recipes so that WeightWatchers itself computes the points, and track meals, water and activity. ${totals.all} MCP tools (${totals.read} read-only, ${totals.write} write, ${totals.destructive} destructive). Runs locally with the member's own sign-in; no server in between, no telemetry.

Important: not affiliated with, endorsed by or supported by WW International, Inc. "WeightWatchers" and "WW" are trademarks of their owners. WeightWatchers has no public API; this project uses the private API behind the WW apps, which may violate the WeightWatchers Terms of Service and can change without notice. Only region \`de\` (weightwatchers.de) is tested. ChatGPT is not supported as a connector (it needs a remote OAuth server; this project runs locally). Not medical advice.

Install: \`npx --package unofficial-weightwatchers-mcp ww login\` once, then add the stdio server \`npx -y unofficial-weightwatchers-mcp\` to the MCP client. Requires Node.js 20+.

## Docs

- [Setup](${abs('/setup/')}): requirements, sign-in, sessions, regions, environment variables, any MCP client
- [Claude Desktop and Claude Code](${abs('/setup/claude/')}): one-click .mcpb extension, claude mcp add
- [Cursor](${abs('/setup/cursor/')}): mcp.json entry
- [VS Code](${abs('/setup/vs-code/')}): .vscode/mcp.json with servers and type stdio
- [All MCP tools](${abs('/tools/')}): every tool with description, parameters and example arguments
- [ww command line](${abs('/cli/')}): CLI reference
- [Node.js library](${abs('/library/')}): the WeightWatchers class, sessions, methods, errors
- [Local HTTP API](${abs('/http-api/')}): ww serve, REST with OpenAPI 3.1, MCP over HTTP
- [Troubleshooting](${abs('/troubleshooting/')})
- [FAQ](${abs('/faq/')})

## Optional

- [Unofficial Samsung Food MCP](${SF_SITE}): sister project for Samsung Food recipes; run both and the assistant moves a recipe into WeightWatchers
- [QAD Soft](https://qadsoft.dev): publisher
`;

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
