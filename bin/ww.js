#!/usr/bin/env node
/**
 * ww - CLI for WeightWatchers (unofficial).
 *
 *   ww login [--email you@example.com] [--region de] [--save-password] [--browser] [--password-stdin]
 *   ww logout [--keychain]           remove the stored session (and the stored password)
 *   ww status                        sign-in state
 *   ww refresh                       renew the token
 *   ww day [YYYY-MM-DD]              points, targets, nutrition
 *   ww tracked [YYYY-MM-DD]          tracked foods
 *   ww search <text> [--limit n]     food search
 *   ww recipes [--limit n]           your own recipes
 *   ww foods [--limit n]             your own foods
 *   ww meals [--limit n]             your saved meals
 *   ww favorites [--limit n]         favorite foods
 *   ww water [YYYY-MM-DD]            water of a day
 *   ww weight [--limit n]            weigh-ins, newest first
 *   ww activity [YYYY-MM-DD]         exercises of the week from that day
 *   ww get <path> [--full]           any GET on the cmx host
 *   ww tools                         list the MCP tools
 *   ww serve [--port 8787] [--read-only] [--allow-raw] [--no-mcp] [--rate-limit n]   local HTTP API
 */

import process from 'node:process';
import readline from 'node:readline';
import { WeightWatchers } from '../src/lib.js';
import { today } from '../src/core/config.js';
import { TOOLS, toolAccess } from '../src/tools/index.js';
import { startLocalLogin, openInBrowser } from '../src/login/local.js';

export function parseArgs(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) flags[key] = true;
      else {
        flags[key] = next;
        i++;
      }
    } else positional.push(a);
  }
  return { flags, positional };
}

const { flags, positional } = parseArgs(process.argv.slice(2));
const [command, ...rest] = positional;
const out = (v) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));

/** Reads a password without echo. */
function askPassword(prompt) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error('No terminal for the password prompt. Use --password-stdin, --browser, or set WW_PASSWORD.'));
    process.stderr.write(prompt);
    readline.emitKeypressEvents(process.stdin);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    let value = '';
    const done = (fn, arg) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener('keypress', onKey);
      process.stderr.write('\n');
      fn(arg);
    };
    const onKey = (str, key) => {
      if (key?.ctrl && key.name === 'c') return done(reject, new Error('Cancelled.'));
      if (key?.name === 'return' || key?.name === 'enter') return done(resolve, value);
      if (key?.name === 'backspace') value = value.slice(0, -1);
      else if (str && !key?.ctrl && !key?.meta) value += str;
    };
    process.stdin.on('keypress', onKey);
  });
}

async function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  return new Promise((resolve) => rl.question(question, (a) => (rl.close(), resolve(a.trim()))));
}

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

function fmtDay(s) {
  const p = s.pointsDetails ?? {};
  const lines = [
    `${s.date}`,
    '',
    `  Points today     ${p.dailyPointsUsed ?? 0} of ${p.dailyPointTarget ?? '?'}   (remaining: ${p.dailyPointsRemaining ?? '?'})`,
    `  Weekly allowance ${p.weeklyPointAllowanceUsed ?? 0} of ${p.weeklyPointAllowance ?? '?'}   (remaining: ${p.weeklyPointAllowanceRemaining ?? '?'})`,
    `  Activity         ${p.weeklyActivityPointsEarned ?? 0} earned`,
  ];
  if (p.calories !== undefined) {
    const t = p.targets ?? {};
    const span = (x) => (x ? `${x.min ?? '-'}-${x.max ?? '-'}` : '-');
    lines.push(
      '',
      `  Calories         ${Math.round(p.calories)}  (target ${span(t.calories)})`,
      `  Protein          ${Math.round(p.proteinGrams)} g  (target ${span(t.proteinGrams)})`,
      `  Carbohydrates    ${Math.round(p.carbsGrams)} g  (target ${span(t.carbsGrams)})`,
      `  Fat              ${Math.round(p.fatGrams)} g  (target ${span(t.fatGrams)})`,
      `  Fiber            ${Math.round(p.fiberGrams)} g  (target ${span(t.fiberGrams)})`
    );
  }
  if (p.weight) lines.push('', `  Weight           ${p.weight} ${p.weightUnit} (as of ${p.weightDate})`);
  return lines.join('\n');
}

const HELP = [
  'ww - WeightWatchers CLI (unofficial, not affiliated with WW)',
  '',
  '  ww login [--email you@example.com] [--region de] [--save-password] [--browser] [--password-stdin]',
  '                                   sign in; the password is asked without echo and never written to auth.json.',
  '                                   --save-password puts it into the system credential store,',
  '                                   --browser uses a local page instead of the terminal prompt',
  '  ww logout [--keychain]           remove the stored session (--keychain: the stored password too)',
  '  ww status                        sign-in state',
  '  ww refresh                       renew the token',
  '',
  '  ww day [YYYY-MM-DD]              points, targets, nutrition',
  '  ww tracked [YYYY-MM-DD]          tracked foods',
  '  ww search <text> [--limit n]     food search',
  '  ww recipes [--limit n]           your own recipes with points per serving',
  '  ww foods [--limit n]             your own foods',
  '  ww meals [--limit n]             your saved meals',
  '  ww favorites [--limit n]         favorite foods',
  '  ww water [YYYY-MM-DD]            water of a day',
  '  ww weight [--limit n]            weigh-ins, newest first',
  '  ww activity [YYYY-MM-DD]         exercises of the seven days from that day',
  '  ww get <path> [--full]           any GET on the cmx host',
  '  ww serve [--host h] [--port n] [--read-only] [--allow-raw] [--no-mcp] [--rate-limit n] [--show-key]',
  '                                   local HTTP API: REST, OpenAPI at /openapi.json, MCP at /mcp (docs/http-api.md)',
  '  ww tools                         list the MCP tools',
  '',
  'Everywhere: --json for raw output, --region <tld> (default: WW_REGION or de).',
  'Unattended renewal: WW_EMAIL + WW_PASSWORD, or --save-password.',
].join('\n');

async function main() {
  const ww = new WeightWatchers({ region: typeof flags.region === 'string' ? flags.region : undefined });
  const auth = ww.auth;

  switch (command) {
    case 'login': {
      let email = typeof flags.email === 'string' ? flags.email : (rest[0] ?? process.env.WW_EMAIL);
      if (flags.browser) {
        const login = await startLocalLogin({ auth });
        console.error(`Opening ${login.url.replace(/\?k=.*/, '?k=...')} in your browser (full link below if it does not open).`);
        if (!openInBrowser(login.url)) console.error('No browser launcher found.');
        console.error(login.url);
        const r = await login.result;
        return out(`Signed in as ${r.email}. Session stored in ${auth.file}.${r.passwordSaved ? ' Password stored in the system credential store.' : ''}`);
      }
      if (!email) email = await ask('E-mail: ');
      if (!email) throw new Error('Usage: ww login --email you@example.com');
      const password = flags['password-stdin']
        ? await readStdin()
        : (process.env.WW_PASSWORD || (await askPassword('Password (not stored unless --save-password): ')));
      if (!password) throw new Error('No password entered.');
      const res = await auth.login(email, password, { savePassword: Boolean(flags['save-password']) });
      return out(
        [
          `Signed in as ${email} (region ${res.region})`,
          `Member: ${res.memberId}`,
          `Token valid until: ${res.expiresAt?.toLocaleString() ?? 'unknown'}`,
          `Session stored in ${auth.file}.`,
          res.passwordSaved
            ? 'Password stored in the system credential store; the session renews itself when it expires.'
            : 'The WW session lasts a few hours. To renew it unattended, set WW_EMAIL and WW_PASSWORD, or sign in again with --save-password.',
        ].join('\n')
      );
    }

    case 'logout': {
      const r = await auth.logout({ keychain: Boolean(flags.keychain) });
      return out(r.removedSession ? 'Session removed.' : 'No stored session.');
    }

    case 'status': {
      const s = await auth.status();
      if (!s.loggedIn) return out(`Not signed in. Run: ww login --email you@example.com\n${JSON.stringify(s, null, 2)}`);
      return out(s);
    }

    case 'refresh':
      await auth.token({ force: true });
      return out('Token renewed.');

    case 'day': {
      const s = await ww.daySummary(rest[0] ?? today());
      return out(flags.json ? s : fmtDay(s));
    }

    case 'tracked': {
      const date = rest[0] ?? today();
      const t = await ww.tracked(date);
      if (flags.json) return out(t);
      const lines = [`Tracked on ${date}`, ''];
      let any = false;
      for (const [meal, items] of Object.entries(t.meals)) {
        if (!items.length) continue;
        any = true;
        lines.push(`  ${meal}`);
        for (const i of items) lines.push(`    ${i.name ?? '(no name)'}   ${i.points ?? '?'} P   [${i.sourceType}/${i.foodId}]`);
      }
      if (!any) lines.push('  (nothing tracked)');
      return out(lines.join('\n'));
    }

    case 'search': {
      const q = rest.join(' ');
      if (!q) throw new Error('Usage: ww search <text>');
      const r = await ww.search(q, { limit: Number(flags.limit) || 10 });
      if (flags.json) return out(r);
      return out((r?.hits ?? []).map((h) => `${h._displayName ?? h.name}   [${h.sourceType}/${h._id}]`).join('\n') || '(no hits)');
    }

    case 'recipes': {
      const r = await ww.memberRecipes({ limit: Number(flags.limit) || 25 });
      if (flags.json) return out(r);
      return out((r?.hits ?? []).map((h) => `${h.name}   ${h.points ?? '?'} P/serving of ${h.servingSize}   [${h.sourceType}/${h._id}]`).join('\n') || '(no recipes)');
    }

    case 'foods': {
      const r = await ww.memberFoods({ limit: Number(flags.limit) || 25 });
      if (flags.json) return out(r);
      return out((r?.hits ?? []).map((h) => `${h.name}   ${h.points ?? '?'} P   [${h.sourceType}/${h._id}]`).join('\n') || '(no own foods)');
    }

    case 'meals': {
      const r = await ww.memberMeals({ limit: Number(flags.limit) || 25 });
      if (flags.json) return out(r);
      return out((r?.hits ?? []).map((h) => `${h.name}   ${h.points ?? '?'} P   [${h.sourceType}/${h._id}]`).join('\n') || '(no saved meals)');
    }

    case 'favorites': {
      const r = await ww.favoriteFoods({ limit: Number(flags.limit) || 25 });
      if (flags.json) return out(r);
      return out((r?.hits ?? []).map((h) => `${h._displayName ?? h.name}   ${h.points ?? '?'} P   [${h.sourceType}/${h._id}]`).join('\n') || '(no favorites)');
    }

    case 'water': {
      const date = rest[0] ?? today();
      const w = await ww.water(date);
      if (flags.json) return out(w);
      return out(w?.amount === undefined ? `${date}: no water logged` : `${date}: ${w.amount} x ${w.servingSize} ${w.unit}`);
    }

    case 'weight': {
      const all = await ww.weightEntries();
      const list = (Array.isArray(all) ? all : []).slice().sort((a, b) => String(b.weighDate).localeCompare(String(a.weighDate)));
      const shown = list.slice(0, Number(flags.limit) || 10);
      if (flags.json) return out(shown);
      return out(shown.map((e) => `${e.weighDate}   ${e.weight} ${e.units}`).join('\n') || '(no weigh-ins)');
    }

    case 'activity': {
      const date = rest[0] ?? today();
      const r = await ww.exercisesWeekly(date);
      if (flags.json) return out(r);
      return out((r?.exercises ?? []).map((e) => `${e.trackDate} ${e.trackTime}   ${e.name}   ${e.minutes} min   ${e.points ?? '?'} P   [${e.id}]`).join('\n') || `(no exercises from ${date})`);
    }

    case 'get': {
      if (!rest[0]) throw new Error('Usage: ww get api/v3/public/foods/<id>');
      return out(await ww.call(rest[0], { query: flags.full ? { fullDetails: true } : undefined }));
    }

    case 'serve': {
      const { runServe } = await import('../src/http/serve.js');
      await runServe(flags);
      return; // the open server keeps the process alive
    }

    case 'tools':
      return out(TOOLS.map((t) => `${t.name.padEnd(32)} ${toolAccess(t)}`).join('\n'));

    default:
      return console.log(HELP);
  }
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
