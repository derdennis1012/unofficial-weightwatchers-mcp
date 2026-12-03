// Regenerates src/data/tools.json from the real tool definitions in ../src/tools.
// Needs the root package's dependencies (`npm ci` in the repo root). The generated file is
// committed, so a local site build works without them; CI runs this before every build.
//   node scripts/sync-tools.mjs           write src/data/tools.json
//   node scripts/sync-tools.mjs --check   exit 1 if it is out of date
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { TOOLS, TOOL_AREAS, toolArea } = await import('../../src/tools/index.js');

const kindOf = (a) => (a.readOnlyHint ? 'read' : a.destructiveHint ? 'destructive' : 'write');
const firstSentence = (s) => {
  const m = String(s).match(/^(.+?[.!?])(\s|$)/s);
  return (m ? m[1] : String(s)).replace(/\s+/g, ' ').trim();
};
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().replace(/ +/g, '-');

const areas = TOOL_AREAS.map(([label]) => ({ id: slug(label), label, tools: [] }));
for (const t of TOOLS) {
  const area = areas.find((a) => a.label === toolArea(t.name));
  area.tools.push({ name: t.name, kind: kindOf(t.annotations), summary: firstSentence(t.description) });
}
const totals = { all: TOOLS.length, read: 0, write: 0, destructive: 0 };
for (const t of TOOLS) totals[kindOf(t.annotations)]++;

const out = fileURLToPath(new URL('../src/data/tools.json', import.meta.url));
const json = JSON.stringify({ generatedFrom: 'src/tools/*.js', totals, areas: areas.filter((a) => a.tools.length) }, null, 2) + '\n';
if (process.argv.includes('--check')) {
  const same = fs.existsSync(out) && fs.readFileSync(out, 'utf8') === json;
  console.log(same ? 'tools.json is up to date' : 'tools.json is out of date: run npm run sync-tools');
  process.exit(same ? 0 : 1);
}
fs.writeFileSync(out, json);
console.log(`tools.json: ${totals.all} tools (${totals.read} read, ${totals.write} write, ${totals.destructive} destructive)`);
for (const a of areas) console.log(`  ${a.label}: ${a.tools.length}`);
