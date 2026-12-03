// The reference pages: setup (overview and one page per client), tools, CLI, library, HTTP API,
// troubleshooting and FAQ. Text comes from docs/*.md and from the tool definitions, so the pages
// stay as current as the documentation in the repository.
import fs from 'node:fs';
import path from 'node:path';
import { render, section, without } from './md.mjs';
import { esc } from './highlight.mjs';
import { logo } from './logos.mjs';
import { FAQ, faqText } from './faq.mjs';
import { APP_ID, DOCS, MCPB, REPO, SF_SITE, abs, arrow, breadcrumbLd, crumbs, PERSON } from './layout.mjs';

const KIND_LABEL = { read: 'read-only', write: 'write', destructive: 'destructive' };

/* ------------------------------------------------------------------ links between docs */
const DOC_PAGES = {
  'getting-started.md': '/setup/',
  'mcp-clients.md': '/setup/#any-mcp-client',
  'claude-desktop.md': '/setup/claude/',
  'cli.md': '/cli/',
  'library.md': '/library/',
  'http-api.md': '/http-api/',
  'tools.md': '/tools/',
  'faq.md': '/faq/',
  'configuration.md': '/setup/#environment-variables',
  'troubleshooting.md': '/troubleshooting/',
};

export function linkMap(href) {
  if (/^(https?:|mailto:|#)/.test(href)) return null;
  const [file, hash] = href.split('#');
  if (DOC_PAGES[file]) {
    const base = DOC_PAGES[file].split('#')[0];
    return hash ? `${base}#${hash}` : DOC_PAGES[file];
  }
  if (file.startsWith('../')) return `${REPO}/blob/main/${file.slice(3)}${hash ? `#${hash}` : ''}`;
  return `${DOCS}${file}${hash ? `#${hash}` : ''}`;
}

/* ------------------------------------------------------------------ page frame */
const UNOFFICIAL = `<p class="unofficial"><span class="kind-dot" data-kind="destructive" aria-hidden="true"></span><span><strong class="font-semibold text-ink-2">Unofficial.</strong> Not affiliated with WeightWatchers (WW International, Inc.). Uses the private API behind the WW apps, which may break and may violate the WW terms. <a class="link" href="/faq/#account">What that means</a></span></p>`;

/** Rows of related pages at the end of a page: title, one line, arrow. */
const related = (items) => `<section class="wrap pb-24" aria-labelledby="next-title">
  <h2 id="next-title" class="foot-h">Continue with</h2>
  <ul class="next-list mt-4">${items
    .map(([href, title, line]) => `<li><a href="${href}"${href.startsWith('/setup') ? ' data-track="setup_clicked"' : ''}><span class="t">${esc(title)}</span><span class="s">${esc(line)}</span>${arrow('arr size-5 flex-none')}</a></li>`)
    .join('')}</ul>
</section>`;

function tocHtml(toc, label = 'On this page') {
  if (toc.length < 2) return '';
  return `<nav class="toc" aria-label="${label}"><p class="foot-h">${label}</p><ol>${toc.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ol></nav>`;
}

function docBody({ trail, h1, lede, html, toc, next, before = '', wide = false }) {
  return `<div class="wrap pt-8 sm:pt-10" data-place="page-head">
  ${crumbs(trail)}
  <div class="mt-8 max-w-[880px] sm:mt-10">
    <h1 class="display text-[40px] sm:text-[54px] lg:text-[64px]">${h1}</h1>
    <p class="lede mt-5 max-w-[62ch]">${lede}</p>
    ${UNOFFICIAL}
  </div>
</div>
${before}
<div class="wrap doc-grid mt-12 pb-20 sm:mt-16${wide ? ' doc-grid-wide' : ''}">
  <aside class="doc-aside">${tocHtml(toc)}</aside>
  <article class="prose" data-place="article">
${html}
  </article>
</div>
${next ? related(next) : ''}`;
}

const articleLd = ({ path, headline, description, trail, type = 'TechArticle', extra = {} }) => [
  {
    '@type': type,
    '@id': `${abs(path)}#article`,
    headline,
    description,
    url: abs(path),
    inLanguage: 'en',
    isPartOf: { '@id': abs('/') + '#website' },
    about: { '@id': APP_ID },
    author: PERSON,
    publisher: { '@id': 'https://qadsoft.dev/#org' },
    dateModified: extra.dateModified,
    ...extra,
  },
  breadcrumbLd(trail),
];

/* ------------------------------------------------------------------ shared setup blocks */
const PROMPTS = [
  ['How many points do I have left today?', ['ww_day']],
  ['What did I track yesterday, and how many points was dinner?', ['ww_tracked']],
  ['Save this recipe in WeightWatchers and track one serving for dinner: …', ['ww_search_food', 'ww_create_my_recipe', 'ww_track']],
  ['Log 30 minutes of cycling for today.', ['ww_search_activity', 'ww_log_activity']],
];
const promptsHtml = () => `<h2 id="try-it"><a class="anchor" href="#try-it" aria-hidden="true" tabindex="-1">#</a>Try it</h2>
<p>Ask in plain words. The assistant picks the tools; a client that asks before writing shows each write call first.</p>
<ul class="prompt-list">${PROMPTS.map(([p, tools]) => `<li><p class="q">“${esc(p)}”</p><p class="tl">${tools.map((t) => `<a href="/tools/#${t}"><code>${t}</code></a>`).join('')}</p></li>`).join('')}</ul>
`;

const SIGN_IN_FIRST = `## Before you start

Node.js 20 or newer and a WeightWatchers account that signs in with e-mail and password. Sign in once in a terminal; the server reuses the stored session:

\`\`\`bash
npx --package unofficial-weightwatchers-mcp ww login
\`\`\`

The password goes to WeightWatchers and is not written to disk. Prefer not to use a terminal? Ask the assistant to sign you in later: the \`ww_login\` tool opens a local page in your browser, so the password never passes through the chat. More on sign-in, sessions and regions: [Getting started](getting-started.md).
`;

/* ------------------------------------------------------------------ setup pages */
function setupPages(docs) {
  const mc = docs['mcp-clients.md'];
  const cd = docs['claude-desktop.md'];
  const ts = docs['troubleshooting.md'];
  const permissions = section(mc, 'Tool permissions');
  const nothing = section(ts, 'Nothing happens in the AI client');
  const after = (md) => `${md}\n\n## Let it ask before it writes\n\n${permissions}\n\n## If nothing happens\n\n${nothing}\n\nMore in [Troubleshooting](troubleshooting.md).\n`;
  const trailSetup = [{ href: '/', label: 'Home' }, { href: '/setup/', label: 'Setup' }];
  const out = [];

  /* /setup/ ------------------------------------------------------------ */
  {
    const gs = without(docs['getting-started.md'].replace(/^# .*\n/, '').replace(/^> [\s\S]*?\n\n/m, ''), 'Connect an AI client', 'Next');
    const intro = mc.replace(/^# .*\n/, '').split('\n## ')[0].trim();
    const generic = section(mc, 'Any other client (generic stdio)');
    const chat = section(mc, 'Signing in from the chat');
    const cfg = without(docs['configuration.md'].replace(/^# .*\n/, ''), 'Client settings');
    const md = `${gs.replace('This page takes you from nothing to a connected AI client and your first commands.\nFor the MCP client setup see [MCP clients](mcp-clients.md).', '')}

## Any MCP client

${intro}

### Generic stdio

${generic}

### Signing in from the chat

${chat}

${cfg.replace(/^## /gm, '## ')}
`;
    const { html, toc } = render(md, { linkMap });
    const clients = `<div class="wrap mt-12 sm:mt-14">
  <ul class="client-pick" aria-label="Setup by client">
    ${[
      ['/setup/claude/', 'claude', 'Claude Desktop and Code', 'One-click extension or one command'],
      ['/setup/cursor/', 'cursor', 'Cursor', 'mcp.json, global or per project'],
      ['/setup/vs-code/', 'vscode', 'VS Code', '.vscode/mcp.json, Copilot agent mode'],
      ['/http-api/', 'n8n', 'n8n and HTTP tools', 'ww serve: REST and MCP over HTTP'],
    ]
      .map(([href, id, t, s]) => `<li><a href="${href}" data-track="setup_clicked">${logo(id, 'size-8 flex-none')}<span class="min-w-0"><span class="t">${t}</span><span class="s">${s}</span></span>${arrow('arr size-4 flex-none')}</a></li>`)
      .join('\n    ')}
  </ul>
</div>`;
    const trail = trailSetup;
    out.push({
      path: '/setup/',
      sources: ['docs/getting-started.md', 'docs/mcp-clients.md', 'docs/configuration.md'],
      title: 'Set up the WeightWatchers MCP server: sign-in, clients, config',
      ogTitle: 'Set up the unofficial WeightWatchers MCP server',
      description: 'Install the unofficial WeightWatchers MCP server: sign in once with ww login, connect Claude, Cursor or VS Code, pick a region, and configure sessions and passwords.',
      body: docBody({
        trail,
        h1: 'Set up the WeightWatchers MCP server',
        lede: 'Node.js 20, a WeightWatchers login with e-mail and password, one sign-in. Then connect your AI client below, or use the <code>ww</code> command line straight away.',
        html,
        toc,
        before: clients,
        next: [
          ['/setup/claude/', 'Claude Desktop and Claude Code', 'The one-click extension and the claude mcp add command.'],
          ['/tools/', 'All MCP tools', 'What each of the tools reads or changes, with parameters.'],
          ['/troubleshooting/', 'Troubleshooting', 'Expired sessions, regions, keychains, silent clients.'],
        ],
      }),
      ld: (d) => articleLd({ path: '/setup/', headline: 'Set up the WeightWatchers MCP server', description: 'Sign in, connect an MCP client and configure the unofficial WeightWatchers MCP server.', trail, type: 'HowTo', extra: { dateModified: d, name: 'Set up the WeightWatchers MCP server', step: [
        { '@type': 'HowToStep', name: 'Install Node.js 20 or newer', text: 'The server and the ww command run on Node.js 20 or newer.' },
        { '@type': 'HowToStep', name: 'Sign in once', text: 'Run npx --package unofficial-weightwatchers-mcp ww login and enter your WeightWatchers e-mail and password.' },
        { '@type': 'HowToStep', name: 'Connect your AI client', text: 'Add the server with the command npx -y unofficial-weightwatchers-mcp to Claude, Cursor, VS Code or another MCP client and restart it.' },
        { '@type': 'HowToStep', name: 'Ask', text: 'Ask: How many points do I have left today?' },
      ] } }),
    });
  }

  /* /setup/claude/ ----------------------------------------------------- */
  {
    const manual = section(mc, 'Claude Desktop').split('\n').slice(1).join('\n').replace(/^One click:.*\n/m, '').trim();
    const md = `${SIGN_IN_FIRST.replace('Sign in once in a terminal; the server reuses the stored session:', 'With the extension below you can skip the terminal and sign in from the chat. For Claude Code, sign in once in a terminal; the server reuses the stored session:')}
## Claude Desktop: the one-click extension

${section(cd, 'Install')}

The extension is a \`.mcpb\` bundle attached to every release: [download unofficial-weightwatchers-mcp.mcpb](${MCPB}).

### Sign in from the chat

${section(cd, 'Sign in')}

## Claude Desktop: manual configuration

Prefer to manage the server yourself? ${manual.charAt(0).toUpperCase() + manual.slice(1)}

## Claude Code

${section(mc, 'Claude Code')}
`;
    const { html, toc } = render(after(md).replace('## Let it ask', `${'\u0000'}## Let it ask`), { linkMap });
    const full = html.replace('\u0000', promptsHtml());
    toc.splice(toc.findIndex((t) => t.id === 'let-it-ask-before-it-writes'), 0, { id: 'try-it', text: 'Try it' });
    const trail = [...trailSetup, { href: '/setup/claude/', label: 'Claude' }];
    out.push({
      path: '/setup/claude/',
      sources: ['docs/claude-desktop.md', 'docs/mcp-clients.md'],
      title: 'WeightWatchers in Claude Desktop and Claude Code (MCP setup)',
      ogTitle: 'Use WeightWatchers from Claude: Desktop extension and Claude Code',
      description: 'Connect WeightWatchers to Claude: install the one-click .mcpb extension in Claude Desktop or run claude mcp add in Claude Code, sign in, and ask for your points.',
      body: docBody({
        trail,
        h1: 'WeightWatchers in Claude Desktop and Claude Code',
        lede: 'Install the extension with one click in Claude Desktop, or add the server with one command in Claude Code. Then ask Claude for your points, paste a recipe or log a meal.',
        html: full,
        toc,
        before: `<div class="wrap mt-10"><div class="setup-cta"><span class="size-10 flex-none">${logo('claude', 'size-10')}</span><div class="min-w-0 flex-1"><p class="font-semibold">Claude Desktop, one click</p><p class="text-[14px] text-muted">Download the extension, double-click, Install.</p></div><a class="btn btn-primary" href="${MCPB}">Download .mcpb</a></div></div>`,
        next: [
          ['/tools/', 'All MCP tools', 'What Claude can read and change in your WW account.'],
          ['/setup/', 'Sign-in, regions and configuration', 'Sessions, password storage and environment variables.'],
          ['/faq/', 'FAQ', 'Data flow, regions, ChatGPT and the terms of service.'],
        ],
      }),
      ld: (d) => articleLd({ path: '/setup/claude/', headline: 'WeightWatchers in Claude Desktop and Claude Code', description: 'Set up the unofficial WeightWatchers MCP server in Claude Desktop and Claude Code.', trail, extra: { dateModified: d } }),
    });
  }

  /* /setup/cursor/ and /setup/vs-code/ ---------------------------------- */
  const client = ({ slug, name, logoId, heading, h1, lede, title, ogTitle, description, add, check }) => {
    const md = `${SIGN_IN_FIRST}
## Add the server

${add}

## Check the connection

${check}
`;
    const { html, toc } = render(after(md).replace('## Let it ask', `${'\u0000'}## Let it ask`), { linkMap });
    const full = html.replace('\u0000', promptsHtml());
    toc.splice(toc.findIndex((t) => t.id === 'let-it-ask-before-it-writes'), 0, { id: 'try-it', text: 'Try it' });
    const trail = [...trailSetup, { href: `/setup/${slug}/`, label: name }];
    return {
      path: `/setup/${slug}/`,
      sources: ['docs/mcp-clients.md', 'docs/troubleshooting.md'],
      title,
      ogTitle,
      description,
      body: docBody({
        trail,
        h1,
        lede,
        html: full,
        toc,
        before: `<div class="wrap mt-10"><div class="setup-cta"><span class="size-10 flex-none">${logo(logoId, 'size-10')}</span><div class="min-w-0 flex-1"><p class="font-semibold">${heading}</p><p class="text-[14px] text-muted">The same server and tools as in Claude, configured for ${name}.</p></div><a class="btn btn-quiet" href="#add-the-server">Show the config</a></div></div>`,
        next: [
          ['/tools/', 'All MCP tools', `What ${name} can read and change in your WW account.`],
          ['/setup/claude/', 'Claude Desktop and Claude Code', 'The one-click extension and the claude mcp add command.'],
          ['/http-api/', 'Local HTTP API', 'The same tools over REST and MCP over HTTP.'],
        ],
      }),
      ld: (d) => articleLd({ path: `/setup/${slug}/`, headline: h1, description, trail, extra: { dateModified: d } }),
    };
  };

  out.push(
    client({
      slug: 'cursor',
      name: 'Cursor',
      logoId: 'cursor',
      heading: 'Cursor reads MCP servers from mcp.json',
      h1: 'WeightWatchers MCP in Cursor',
      lede: 'Add one entry to Cursor’s <code>mcp.json</code> and the agent can read your WW day, look up foods, save recipes so WW computes the points, and track meals.',
      title: 'WeightWatchers MCP in Cursor: mcp.json setup and first prompts',
      ogTitle: 'Use WeightWatchers from Cursor (unofficial MCP server)',
      description: 'Set up the unofficial WeightWatchers MCP server in Cursor: the mcp.json entry, global or per project, how to check the connection and what to ask the agent first.',
      add: `${section(mc, 'Cursor')}

To pass a region or other settings, add an \`env\` block, for example \`"env": { "WW_REGION": "de" }\`. All variables: [Configuration](configuration.md). On Windows, if Cursor cannot start \`npx\` directly, use \`"command": "cmd"\` with \`"args": ["/c", "npx", "-y", "unofficial-weightwatchers-mcp"]\`.`,
      check: 'Restart Cursor after saving the file. In Cursor’s settings, the MCP section lists `weightwatchers` with its tools once the server started; an error there usually means `node` or `npx` was not found (see below). Then open the chat in agent mode, where MCP tools are available.',
    }),
    client({
      slug: 'vs-code',
      name: 'VS Code',
      logoId: 'vscode',
      heading: 'VS Code reads MCP servers from .vscode/mcp.json',
      h1: 'WeightWatchers MCP in VS Code',
      lede: 'One file in your workspace connects GitHub Copilot’s agent mode to your WW account: points, diary, food search, recipes and tracking.',
      title: 'WeightWatchers MCP in VS Code: Copilot agent mode setup',
      ogTitle: 'Use WeightWatchers from VS Code and GitHub Copilot (unofficial)',
      description: 'Connect the unofficial WeightWatchers MCP server to VS Code: the .vscode/mcp.json entry with servers and type stdio, checking the connection, and first prompts for Copilot.',
      add: `${section(mc, 'VS Code')}

Settings such as the region go into an \`env\` object in the same entry, for example \`"env": { "WW_REGION": "de" }\`. All variables: [Configuration](configuration.md).`,
      check: 'Save the file. VS Code shows the server in `mcp.json` with a control to start it, and lists its state in the MCP server view. Open Copilot Chat, switch to agent mode, and check that the WeightWatchers tools are enabled in the tools picker.',
    })
  );
  return out;
}

/* ------------------------------------------------------------------ plain doc pages */
function docPages(docs) {
  const strip = (md) => md.replace(/^# .*\n/, '');
  const defs = [
    {
      file: 'cli.md',
      path: '/cli/',
      label: 'CLI',
      title: 'ww: a WeightWatchers command line for points, diary and recipes',
      ogTitle: 'ww, the unofficial WeightWatchers command line',
      description: 'Reference for ww, the unofficial WeightWatchers CLI: sign in, check your points with ww day, list tracked foods, search foods, recipes and weight, and start the local HTTP API.',
      h1: 'The ww command line',
      lede: 'Your WW day, diary, recipes, foods, water, activity and weight as plain text in the terminal, or as JSON with <code>--json</code>. It also signs you in and starts the local HTTP API.',
      md: (m) => strip(m).replace(/^The `ww` command\. /, ''),
      next: [
        ['/http-api/', 'Local HTTP API', 'ww serve: REST, OpenAPI and MCP over HTTP.'],
        ['/setup/', 'Getting started', 'Sign in, regions, sessions and configuration.'],
        ['/tools/', 'All MCP tools', 'The write tools the CLI leaves to your assistant.'],
      ],
    },
    {
      file: 'library.md',
      path: '/library/',
      label: 'Library',
      title: 'WeightWatchers API for Node.js: the unofficial library',
      ogTitle: 'An unofficial WeightWatchers API client for Node.js',
      description: 'Use WeightWatchers from Node.js: the unofficial library with sign-in and session storage, methods for points, diary, food search, recipes and weight, errors and framework notes.',
      h1: 'WeightWatchers from Node.js',
      lede: 'The <code>WeightWatchers</code> class behind the MCP server, for your own backend: sign-in and session storage, every method, typed errors and notes for bundlers and frameworks.',
      md: strip,
      next: [
        ['/http-api/', 'Local HTTP API', 'The same calls from any language, over REST.'],
        ['/tools/', 'All MCP tools', 'The tool layer built on these methods.'],
        ['/faq/#node-api', 'Is there an official API?', 'What “unofficial” means for your project.'],
      ],
    },
    {
      file: 'http-api.md',
      path: '/http-api/',
      label: 'HTTP API',
      title: 'Local WeightWatchers REST API with OpenAPI: ww serve',
      ogTitle: 'A local REST API and MCP over HTTP for WeightWatchers',
      description: 'ww serve starts a local REST API for WeightWatchers with OpenAPI 3.1 and MCP over HTTP: for scripts, n8n, Home Assistant or your own backend. API key, read-only mode, examples.',
      h1: 'Local HTTP API for WeightWatchers',
      lede: '<code>ww serve</code> exposes the same tools as REST/JSON with an OpenAPI 3.1 description, and as MCP over HTTP at <code>/mcp</code>. For scripts, n8n, Home Assistant or a backend in any language.',
      md: strip,
      next: [
        ['/tools/', 'All MCP tools', 'Every endpoint’s arguments, one tool per route.'],
        ['/library/', 'Node.js library', 'Skip HTTP and call the client directly.'],
        ['/cli/', 'ww command line', 'Sign in, check status, start the server.'],
      ],
    },
    {
      file: 'troubleshooting.md',
      path: '/troubleshooting/',
      label: 'Troubleshooting',
      title: 'Troubleshooting the WeightWatchers MCP server and ww CLI',
      ogTitle: 'Troubleshooting: sessions, regions and silent MCP clients',
      description: 'Fix common problems with the unofficial WeightWatchers MCP server and CLI: not signed in, expired sessions, HTTP 401 and 404, region and keychain errors, clients that show no tools.',
      h1: 'Troubleshooting',
      lede: 'Start with <code>ww status</code>: it works offline, shows who is signed in, when the token expires and where a renewal would get its password, and never prints a secret.',
      md: (m) => strip(m).replace(/^Start with `ww status`\. It works offline and never prints a token or password\.\n/m, ''),
      next: [
        ['/setup/', 'Getting started', 'Sign in, sessions and configuration.'],
        ['/faq/', 'FAQ', 'Data flow, regions, ChatGPT and the terms of service.'],
        ['/setup/claude/', 'Claude Desktop and Claude Code', 'The one-click extension and the claude mcp add command.'],
      ],
    },
  ];
  return defs.map((d) => {
    const { html, toc } = render(d.md(docs[d.file]), { linkMap });
    const trail = [{ href: '/', label: 'Home' }, { href: d.path, label: d.label }];
    return {
      path: d.path,
      sources: [`docs/${d.file}`],
      title: d.title,
      ogTitle: d.ogTitle,
      description: d.description,
      body: docBody({ trail, h1: d.h1, lede: d.lede, html, toc, next: d.next }),
      ld: (date) => articleLd({ path: d.path, headline: d.h1, description: d.description, trail, extra: { dateModified: date } }),
    };
  });
}

/* ------------------------------------------------------------------ tools */
function toolsPage(data) {
  const names = new Set(data.areas.flatMap((a) => a.tools.map((t) => t.name)));
  const linkTools = (text, self) => esc(text).replace(/\bww_[a-z_]+\b/g, (n) => (names.has(n) && n !== self ? `<a class="link" href="#${n}"><code>${n}</code></a>` : names.has(n) ? `<code>${n}</code>` : n));
  const paramRows = (t) =>
    t.params
      .flatMap((p) => [
        `<tr><td><code>${esc(p.name)}</code></td><td><code class="ty">${esc(p.type)}</code></td><td>${p.required ? 'yes' : 'no'}</td><td>${linkTools(p.description, t.name)}${p.limits ? ` <span class="lim">(${esc(p.limits)})</span>` : ''}</td></tr>`,
        ...(p.fields ?? []).map((f) => `<tr class="sub"><td><code>${esc(p.name)}[].${esc(f.name)}</code></td><td><code class="ty">${esc(f.type)}</code></td><td>${f.required ? 'yes' : 'no'}</td><td>${linkTools(f.description, t.name)}</td></tr>`),
      ])
      .join('');
  const toolHtml = (t) => `<article class="tool-doc" id="${t.name}" data-kind="${t.kind}">
      <div class="tool-doc-head"><h3><a href="#${t.name}">${t.name}</a></h3><span class="kind-tag" data-kind="${t.kind}"><span class="kind-dot" aria-hidden="true"></span>${KIND_LABEL[t.kind]}${t.idempotent ? ', idempotent' : ''}</span></div>
      <p class="desc">${linkTools(t.description, t.name)}</p>
      ${t.params.length ? `<div class="table-wrap" tabindex="0" role="region" aria-label="Parameters of ${t.name}"><table class="params"><thead><tr><th scope="col">Parameter</th><th scope="col">Type</th><th scope="col">Required</th><th scope="col">Description</th></tr></thead><tbody>${paramRows(t)}</tbody></table></div>` : '<p class="noparams">No parameters.</p>'}
      <div class="example"><span class="lbl">Example arguments</span><pre tabindex="0"><code>${esc(JSON.stringify(t.example))}</code></pre></div>
    </article>`;
  const short = { 'Own recipes and WW recipes': 'Recipes', 'Weight (read only)': 'Weight', 'Account and login': 'Account', 'Raw API access': 'Raw API' };
  const sidebar = `<nav class="toc tool-toc" aria-label="Tools by area"><p class="foot-h">Tools by area</p><ol>${data.areas
    .map((a) => `<li><a href="#${a.id}" class="area">${esc(short[a.label] ?? a.label)} <span>${a.tools.length}</span></a><ol>${a.tools.map((t) => `<li><a href="#${t.name}" data-kind="${t.kind}"><span class="kind-dot" aria-hidden="true"></span>${t.name.replace(/^ww_/, '')}</a></li>`).join('')}</ol></li>`)
    .join('')}</ol></nav>`;
  const { totals } = data;
  const trail = [{ href: '/', label: 'Home' }, { href: '/tools/', label: 'Tools' }];
  const body = `<div class="wrap pt-8 sm:pt-10" data-place="page-head">
  ${crumbs(trail)}
  <div class="mt-8 grid gap-10 sm:mt-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-end lg:gap-16">
    <div>
      <h1 class="display text-[40px] sm:text-[54px] lg:text-[64px]">All ${totals.all} WeightWatchers MCP tools</h1>
      <p class="lede mt-5 max-w-[62ch]">Every tool the server exposes, generated from its code: what it does, what it may change, its parameters and a valid example call. The local HTTP API serves the same tools at <code>POST /v1/tools/{tool}</code>.</p>
      ${UNOFFICIAL}
    </div>
    <div>
      <dl class="grid grid-cols-3 gap-4 text-[13.5px] sm:text-[14px]">
        <div><dt class="flex items-center gap-2 text-muted"><span class="kind-dot" aria-hidden="true"></span>read-only</dt><dd class="mt-1 text-[30px] leading-none font-semibold tracking-[-0.03em] tabular-nums">${totals.read}</dd></div>
        <div><dt class="flex items-center gap-2 text-muted"><span class="kind-dot" data-kind="write" aria-hidden="true"></span>write</dt><dd class="mt-1 text-[30px] leading-none font-semibold tracking-[-0.03em] tabular-nums">${totals.write}</dd></div>
        <div><dt class="flex items-center gap-2 text-muted"><span class="kind-dot" data-kind="destructive" aria-hidden="true"></span>destructive</dt><dd class="mt-1 text-[30px] leading-none font-semibold tracking-[-0.03em] tabular-nums">${totals.destructive}</dd></div>
      </dl>
      <div class="bar mt-4" aria-hidden="true">${['read', 'write', 'destructive'].map((k) => `<span class="bar-seg" data-kind="${k}" style="--share:${((totals[k] / totals.all) * 100).toFixed(3)}%"></span>`).join('')}</div>
      <p class="mt-4 text-[13.5px] leading-relaxed text-muted">Destructive tools can delete or overwrite; deleting is a soft delete at WW. Write and destructive tools change your real account data, so let your client ask first.</p>
    </div>
  </div>
</div>
<div class="wrap doc-grid mt-14 pb-20 sm:mt-20">
  <aside class="doc-aside">${sidebar}</aside>
  <div class="min-w-0" data-place="article">
    ${data.areas
      .map((a) => `<section class="tool-area-sec" id="${a.id}" aria-labelledby="${a.id}-h">
    <h2 id="${a.id}-h" class="tool-area-h">${esc(a.label)} <span>${a.tools.length}</span></h2>
    ${a.tools.map(toolHtml).join('\n    ')}
  </section>`)
      .join('\n')}
  </div>
</div>
${related([
  ['/setup/', 'Set it up', 'Sign in once and connect Claude, Cursor or VS Code.'],
  ['/http-api/', 'Local HTTP API', 'Call any of these tools over REST.'],
  ['/faq/', 'FAQ', 'Data flow, regions, ChatGPT and the terms of service.'],
])}`;
  return {
    path: '/tools/',
    sources: ['site/src/data/tools.json'],
    title: `All ${totals.all} WeightWatchers MCP tools: parameters and examples`,
    ogTitle: `${totals.all} tools for WeightWatchers in Claude, Cursor and VS Code`,
    description: `Reference of all ${totals.all} tools of the unofficial WeightWatchers MCP server: points, diary, food search, recipes, foods, meals, water, activity and weight, with parameters.`,
    body,
    ld: (date) => [
      ...articleLd({ path: '/tools/', headline: `All ${totals.all} WeightWatchers MCP tools`, description: 'Every MCP tool with parameters and example arguments.', trail, extra: { dateModified: date } }),
      {
        '@type': 'ItemList',
        name: 'WeightWatchers MCP tools',
        numberOfItems: totals.all,
        itemListElement: data.areas.flatMap((a) => a.tools).map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, url: abs(`/tools/#${t.name}`) })),
      },
    ],
  };
}

/* ------------------------------------------------------------------ FAQ */
export const faqItem = (f, h = 'h3') => `<details class="faq" id="${f.id}"><summary><${h}>${esc(f.q)}</${h}><span class="faq-icon" aria-hidden="true"></span></summary><p>${f.a}</p></details>`;

function faqPage() {
  const trail = [{ href: '/', label: 'Home' }, { href: '/faq/', label: 'FAQ' }];
  const body = `<div class="wrap pt-8 sm:pt-10" data-place="page-head">
  ${crumbs(trail)}
  <div class="mt-8 grid gap-10 sm:mt-10 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] lg:gap-16">
    <div class="lg:sticky lg:top-28 lg:self-start">
      <h1 class="display text-[40px] sm:text-[54px] lg:text-[64px]">Questions people ask first</h1>
      <p class="lede mt-5">Whether it is official, what it may cost your account, where your data goes, and which clients work.</p>
      ${UNOFFICIAL}
    </div>
    <div data-place="faq">
      ${FAQ.map((f) => faqItem(f, 'h2')).join('\n      ')}
    </div>
  </div>
</div>
<div class="mt-20">${related([
  ['/setup/', 'Set it up', 'Sign in once and connect Claude, Cursor or VS Code.'],
  ['/tools/', 'All MCP tools', 'What each tool reads or changes, with parameters.'],
  ['/troubleshooting/', 'Troubleshooting', 'Expired sessions, regions, keychains, silent clients.'],
])}</div>`;
  return {
    path: '/faq/',
    sources: ['site/scripts/faq.mjs', 'docs/faq.md'],
    title: 'WeightWatchers MCP FAQ: official?, account risk, data, ChatGPT',
    ogTitle: 'FAQ: the unofficial WeightWatchers MCP server',
    description: 'Is there an official WeightWatchers API? Can an account get restricted? Where does data go, does it work with ChatGPT, outside Germany or from Node.js? Short, honest answers.',
    body,
    ld: (date) => [
      { '@type': 'FAQPage', '@id': `${abs('/faq/')}#faq`, url: abs('/faq/'), dateModified: date, isPartOf: { '@id': abs('/') + '#website' }, mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: faqText(f.a) } })) },
      breadcrumbLd(trail),
    ],
  };
}

/* ------------------------------------------------------------------ all */
export function referencePages({ root, tools }) {
  const docs = Object.fromEntries(fs.readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md')).map((f) => [f, fs.readFileSync(path.join(root, 'docs', f), 'utf8')]));
  return [...setupPages(docs), toolsPage(tools), ...docPages(docs), faqPage()];
}

