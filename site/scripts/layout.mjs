// Shared frame of every page: <head> with SEO and social tags, header with navigation, breadcrumbs,
// footer and the structured data that is the same everywhere (publisher, website).
import { markInner } from './brand.mjs';
import { esc } from './highlight.mjs';

export const BASE = '/';
export const SITE_URL = 'https://ww-mcp.qadsoft.dev/';
export const SITE_NAME = 'Unofficial WeightWatchers MCP';
export const REPO = 'https://github.com/derdennis1012/unofficial-weightwatchers-mcp';
export const DOCS = `${REPO}/blob/main/docs/`;
export const NPM = 'https://www.npmjs.com/package/unofficial-weightwatchers-mcp';
export const SF_REPO = 'https://github.com/derdennis1012/unofficial-samsung-food-mcp';
export const SF_SITE = 'https://samsung-food-mcp.qadsoft.dev/';
export const QAD = 'https://qadsoft.dev';
export const MCPB = `${REPO}/releases/latest/download/unofficial-weightwatchers-mcp.mcpb`;
export const RYBBIT_SITE_ID = 12;

/** Main navigation. `match` marks the entry as current for every page below it. */
export const NAV = [
  { href: '/setup/', label: 'Setup', track: 'setup_clicked' },
  { href: '/tools/', label: 'Tools' },
  { href: '/cli/', label: 'CLI' },
  { href: '/library/', label: 'Library' },
  { href: '/http-api/', label: 'HTTP API' },
  { href: '/faq/', label: 'FAQ' },
];

const GITHUB_PATH =
  'M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 0-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.3-3.1-.2-.4-.6-1.6 0-3.2 0 0 1-.3 3.4 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8.1 3.2.8.8 1.3 1.9 1.3 3.1 0 4.7-2.8 5.7-5.5 6 .5.4.9 1.1.9 2.3v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3';
export const githubIcon = (cls = 'size-[18px]') => `<svg viewBox="0 0 24 24" class="${cls}" aria-hidden="true"><path fill="currentColor" d="${GITHUB_PATH}"/></svg>`;
export const arrow = (cls = 'arr size-4') => `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9m-4-4 4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** Reach measurement (self-hosted Rybbit, no cookies). Loads only on the production host and never when
 *  the visitor sends Do Not Track / Global Privacy Control or has switched it off in the footer. The first
 *  block keeps Rybbit from storing a visitor id on the device. The path must match the CSP (nginx).
 *  Identical on every page, so the CSP needs one hash for it. */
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

export const abs = (path) => new URL(path.replace(/^\//, ''), SITE_URL).href;

/* ------------------------------------------------------------------ structured data */
export const ORG = { '@type': 'Organization', '@id': `${QAD}/#org`, name: 'QAD Soft', url: QAD, logo: abs('/apple-touch-icon.png') };
export const PERSON = { '@type': 'Person', '@id': `${SITE_URL}#author`, name: 'Dennis Bölling', url: 'https://github.com/derdennis1012', worksFor: { '@id': ORG['@id'] } };
export const WEBSITE = { '@type': 'WebSite', '@id': `${SITE_URL}#website`, url: SITE_URL, name: SITE_NAME, inLanguage: 'en', publisher: { '@id': ORG['@id'] } };
export const APP_ID = `${SITE_URL}#software`;

export const breadcrumbLd = (crumbs) => ({
  '@type': 'BreadcrumbList',
  itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.label, item: abs(c.href) })),
});

const ldScript = (graph) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>`;

/* ------------------------------------------------------------------ head */
/**
 * @param {object} p
 * @param {string} p.path        '/' or '/tools/'
 * @param {string} p.title       <title>, 50-65 characters
 * @param {string} p.description meta description, 140-160 characters
 * @param {string} [p.ogTitle]   social title, defaults to the title
 * @param {object[]} [p.ld]      extra schema.org nodes for this page
 * @param {boolean} [p.noindex]
 */
export function head({ path, title, description, ogTitle, ld = [], noindex = false, build }) {
  const url = abs(path);
  const graph = noindex ? [] : [ORG, WEBSITE, ...ld];
  return `<meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="robots" content="${noindex ? 'noindex' : 'index, follow, max-image-preview:large'}">
  ${noindex ? '' : `<link rel="canonical" href="${url}">`}
  <meta name="theme-color" content="#f5f7fa">
  <meta name="author" content="Dennis Bölling, QAD Soft">
  <meta property="og:type" content="${path === '/' ? 'website' : 'article'}">
  <meta property="og:site_name" content="${SITE_NAME}">
  <meta property="og:locale" content="en">
  <meta property="og:title" content="${esc(ogTitle ?? title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${SITE_URL}og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="An assistant saves a chickpea curry in WeightWatchers and tracks one serving for lunch">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(ogTitle ?? title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${SITE_URL}og.png">
  <link rel="icon" href="${BASE}favicon.svg" type="image/svg+xml">
  <link rel="icon" href="${BASE}favicon-32.png" sizes="32x32" type="image/png">
  <link rel="apple-touch-icon" href="${BASE}apple-touch-icon.png">
  <link rel="alternate" type="text/plain" href="${BASE}llms.txt" title="Summary for language models">
  <link rel="preload" href="${BASE}fonts/mona-sans.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="${BASE}site.css?v=${build}">
  <script>document.documentElement.classList.add('js')</script>
  ${rybbitSnippet()}
  <script type="module" src="${BASE}main.js?v=${build}"></script>
  <script type="module" src="${BASE}track.js?v=${build}"></script>
  ${graph.length ? ldScript(graph) : ''}`;
}

/* ------------------------------------------------------------------ header */
const brand = (size = 'size-7') =>
  `<svg viewBox="0 0 32 32" class="${size} flex-none" aria-hidden="true">${markInner()}</svg><span class="whitespace-nowrap"><span class="text-muted">unofficial</span> <span class="font-semibold tracking-[-0.01em]">WeightWatchers MCP</span></span>`;

export function header(path) {
  const cur = (href) => (path === href || (href !== '/' && path.startsWith(href)) ? ' aria-current="page"' : '');
  const links = NAV.map((n) => `<a class="nav-link" href="${n.href}"${cur(n.href)}${n.track ? ` data-track="${n.track}"` : ''}>${n.label}</a>`).join('');
  return `<a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">Skip to content</a>
<header data-nav class="sticky top-0 z-40 border-b border-transparent bg-paper/85 backdrop-blur-md transition-colors">
  <div class="wrap flex h-[64px] items-center justify-between gap-4 sm:h-[68px]">
    <a href="${BASE}" class="flex min-w-0 items-center gap-2.5 text-[14px] sm:text-[16px]" aria-label="Unofficial WeightWatchers MCP, home">${brand()}</a>
    <nav aria-label="Main" class="flex items-center gap-1">
      <div class="hidden items-center gap-1 lg:flex">${links}</div>
      <a class="icon-btn ml-2" href="${REPO}" aria-label="Source on GitHub">${githubIcon()}</a>
      <details class="menu lg:hidden" data-menu>
        <summary class="icon-btn" aria-label="Menu"><svg viewBox="0 0 20 20" class="size-[18px]" aria-hidden="true"><path class="m-open" d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path class="m-close" d="m5 5 10 10M15 5 5 15" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></summary>
        <div class="menu-panel">${links}</div>
      </details>
    </nav>
  </div>
</header>`;
}

/* ------------------------------------------------------------------ breadcrumbs */
export const crumbs = (list) =>
  `<nav aria-label="Breadcrumb" class="crumbs"><ol>${list
    .map((c, i) => (i === list.length - 1 ? `<li><span aria-current="page">${esc(c.label)}</span></li>` : `<li><a href="${c.href}">${esc(c.label)}</a></li>`))
    .join('')}</ol></nav>`;

/* ------------------------------------------------------------------ footer */
export function footer() {
  const col = (title, items) =>
    `<div><p class="foot-h">${title}</p><ul class="mt-3 grid gap-2.5">${items.map(([href, label, extra = '']) => `<li><a class="hover:text-ink" href="${href}"${extra}>${label}</a></li>`).join('')}</ul></div>`;
  return `<footer class="border-t border-line">
  <div class="wrap grid gap-10 pt-14 pb-10 text-[14px] text-muted sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
    <div>
      <a href="${BASE}" class="flex items-center gap-2.5 text-[15px] text-ink" aria-label="Unofficial WeightWatchers MCP, home">${brand('size-6')}</a>
      <p class="mt-4 max-w-[44ch] leading-relaxed">Open source, MIT licensed. Made by <a class="link" href="https://github.com/derdennis1012">Dennis Bölling</a> at <a class="link" href="${QAD}">QAD Soft</a>.</p>
    </div>
    ${col('Use it', [['/setup/', 'Getting started', ' data-track="setup_clicked"'], ['/setup/claude/', 'Claude Desktop and Code'], ['/setup/cursor/', 'Cursor'], ['/setup/vs-code/', 'VS Code'], ['/troubleshooting/', 'Troubleshooting']])}
    ${col('Reference', [['/tools/', 'All MCP tools'], ['/cli/', 'ww command line'], ['/library/', 'Node.js library'], ['/http-api/', 'Local HTTP API'], ['/faq/', 'FAQ']])}
    <div>
      <p class="foot-h">Project</p>
      <ul class="mt-3 grid gap-2.5">
        <li><a class="hover:text-ink" href="${REPO}">GitHub</a> · <a class="hover:text-ink" href="${NPM}">npm</a></li>
        <li><a class="hover:text-ink" href="${REPO}/blob/main/CHANGELOG.md">Changelog</a> · <a class="hover:text-ink" href="${REPO}/blob/main/SECURITY.md">Security</a></li>
        <li><a class="hover:text-ink" href="https://buymeacoffee.com/qadsoft">Buy me a coffee</a></li>
      </ul>
      <p class="foot-h mt-7">More from QAD Soft</p>
      <p class="mt-3"><a class="hover:text-ink font-medium text-ink-2" href="${SF_SITE}" data-track="sister_site_clicked">Samsung Food MCP</a><span class="mt-0.5 block text-[13px]">The recipe side: your Samsung Food library in the same assistant.</span></p>
    </div>
  </div>
  <div class="wrap flex flex-col gap-3 border-t border-line py-6 text-[12.5px] leading-relaxed text-muted lg:flex-row lg:items-start lg:justify-between lg:gap-12">
    <p class="max-w-[80ch]">Unofficial. Not affiliated with, endorsed by or supported by WW International, Inc.; “WeightWatchers” and “WW” are trademarks of their owners. Uses a private API that may change; not medical advice.</p>
    <p class="max-w-[52ch] lg:text-right">Visits are counted with a self-hosted Rybbit: no cookies, no IP address stored. <button type="button" class="link" data-optout>Turn measurement off</button></p>
  </div>
</footer>`;
}

/** A whole page. `body` is the content of <main>. */
export function page({ path, build, body, mainClass = '', ...meta }) {
  return `<!doctype html>
<html lang="en">
<head>
  ${head({ path, build, ...meta })}
</head>
<body>
${header(path)}

<main id="main"${mainClass ? ` class="${mainClass}"` : ''}>
${body}
</main>

${footer()}
</body>
</html>
`;
}
