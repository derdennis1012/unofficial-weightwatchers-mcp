// Builds the static site into site/dist. No dependencies.
//   node scripts/build.mjs
//
// Placeholders in src/*.html:  {{BASE}} {{SITE_URL}} {{REPO}} {{DOCS}} {{TOOL_COUNT}} {{BUILD}} {{ACCESS_SUMMARY}}
//                              <!--@tools-->  the tool table, generated from the tool registry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOLS, toolAccess, toolArea } from '../../src/tools/index.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = path.join(ROOT, 'src');
const PUB = path.join(ROOT, 'public');
const DIST = path.join(ROOT, 'dist');

export const BASE = '/unofficial-weightwatchers-mcp/';
export const SITE_URL = `https://derdennis1012.github.io${BASE}`;
export const REPO = 'https://github.com/derdennis1012/unofficial-weightwatchers-mcp';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const firstSentence = (s) => (String(s).match(/^.*?[.!?](?=\s|$)/s)?.[0] ?? String(s)).replace(/\s+/g, ' ').trim();

function toolTable() {
  const rows = TOOLS.map(
    (t) =>
      `<tr><th scope="row"><code>${esc(t.name)}</code></th><td><span class="tag tag-${toolAccess(t).replace('read-only', 'read')}">${toolAccess(t)}</span></td><td>${esc(toolArea(t.name))}</td><td>${esc(firstSentence(t.description))}</td></tr>`
  );
  return `<div class="table-wrap"><table><thead><tr><th scope="col">Tool</th><th scope="col">Access</th><th scope="col">Area</th><th scope="col">What it does</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

const counts = { 'read-only': 0, write: 0, destructive: 0 };
for (const t of TOOLS) counts[toolAccess(t)]++;

const vars = {
  BASE,
  SITE_URL,
  REPO,
  DOCS: `${REPO}/blob/main/docs/`,
  TOOL_COUNT: String(TOOLS.length),
  ACCESS_SUMMARY: `${counts['read-only']} read-only, ${counts.write} write, ${counts.destructive} destructive`,
  BUILD: Date.now().toString(36),
};

function render(html) {
  return html.replace(/<!--@tools-->/g, toolTable()).replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in vars)) throw new Error(`unknown placeholder ${m}`);
    return vars[k];
  });
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
fs.cpSync(PUB, DIST, { recursive: true });
for (const f of fs.readdirSync(SRC)) {
  const from = path.join(SRC, f);
  if (f.endsWith('.html')) fs.writeFileSync(path.join(DIST, f), render(fs.readFileSync(from, 'utf8')));
  else fs.copyFileSync(from, path.join(DIST, f));
}
console.log(`Built ${DIST} (${TOOLS.length} tools)`);
