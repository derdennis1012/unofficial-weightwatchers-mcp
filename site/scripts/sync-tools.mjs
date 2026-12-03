// Regenerates src/data/tools.json from the real tool definitions in ../src/tools.
// Needs the root package's dependencies (`npm ci` in the repo root). The generated file is
// committed, so a local site build works without them.
//   node scripts/sync-tools.mjs           write src/data/tools.json
//   node scripts/sync-tools.mjs --check   exit 1 if it is out of date
//
// Per tool: name, kind, the first sentence (summary, for the start page), the full description,
// the parameters from the zod schema (same rendering as docs/tools.md) and the example arguments.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { TOOLS, TOOL_AREAS, toolArea } = await import('../../src/tools/index.js');
const { toJsonSchema } = await import('../../src/tools/schema.js');

const kindOf = (a) => (a.readOnlyHint ? 'read' : a.destructiveHint ? 'destructive' : 'write');
const flat = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const firstSentence = (s) => {
  const m = String(s).match(/^(.+?[.!?])(\s|$)/s);
  return flat(m ? m[1] : s);
};
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().replace(/ +/g, '-');

function typeOf(p) {
  if (p.enum) return p.enum.map((v) => JSON.stringify(v)).join(' | ');
  if (p.const !== undefined) return JSON.stringify(p.const);
  if (p.anyOf || p.oneOf) return [...new Set((p.anyOf ?? p.oneOf).map(typeOf))].join(' | ');
  if (p.type === 'array') {
    const t = typeOf(p.items ?? {});
    return t.includes(' | ') ? `(${t})[]` : `${t}[]`;
  }
  return p.type ?? 'any';
}

function constraints(p) {
  const c = [];
  if (p.minimum !== undefined) c.push(`min ${p.minimum}`);
  if (p.exclusiveMinimum !== undefined) c.push(`> ${p.exclusiveMinimum}`);
  if (p.maximum !== undefined) c.push(`max ${p.maximum}`);
  if (p.minLength !== undefined && p.minLength > 1) c.push(`min length ${p.minLength}`);
  if (p.maxLength !== undefined) c.push(`max length ${p.maxLength}`);
  if (p.minItems !== undefined) c.push(`min ${p.minItems} items`);
  if (p.maxItems !== undefined) c.push(`max ${p.maxItems} items`);
  if (p.default !== undefined) c.push(`default ${JSON.stringify(p.default)}`);
  return c;
}

function params(schema) {
  const js = toJsonSchema(schema);
  const req = new Set(js.required ?? []);
  return Object.entries(js.properties ?? {}).map(([name, p]) => {
    const out = { name, type: typeOf(p), required: req.has(name), description: flat(p.description) };
    const c = constraints(p);
    if (c.length) out.limits = c.join(', ');
    // Fields of array items (for example ww_track items[]): one level deep is enough to be useful.
    const item = p.type === 'array' && p.items?.type === 'object' ? p.items : null;
    if (item?.properties) {
      const ireq = new Set(item.required ?? []);
      out.fields = Object.entries(item.properties).map(([n, q]) => ({ name: n, type: typeOf(q), required: ireq.has(n), description: flat(q.description) }));
    }
    return out;
  });
}

const areas = TOOL_AREAS.map(([label]) => ({ id: slug(label), label, tools: [] }));
for (const t of TOOLS) {
  const area = areas.find((a) => a.label === toolArea(t.name));
  area.tools.push({
    name: t.name,
    kind: kindOf(t.annotations),
    idempotent: Boolean(t.annotations.idempotentHint && !t.annotations.readOnlyHint),
    summary: firstSentence(t.description),
    description: flat(t.description),
    params: params(t.schema),
    example: t.example ?? {},
  });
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
