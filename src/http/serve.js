/**
 * `ww serve` / `ww-api`: starts the local HTTP API from parsed CLI flags.
 *
 *   --host 127.0.0.1   bind address (non-loopback only when given explicitly, with a warning)
 *   --port 8787        0 = random free port
 *   --read-only        only read tools
 *   --allow-raw        also expose the raw ww_api_call tool
 *   --no-mcp           do not serve MCP over HTTP at /mcp
 *   --rate-limit 120   requests per minute and client address (0 = off)
 *   --show-key         print the API key (creating it if needed) and exit
 *   --quiet            no request log on stderr
 */

import { createApiServer, checkBindHost, DEFAULT_HOST, DEFAULT_PORT, DEFAULT_RATE_LIMIT } from './server.js';
import { loadOrCreateApiKey } from './apikey.js';
import { VERSION } from '../core/version.js';

export const SERVE_HELP = [
  'ww serve - local HTTP API (REST + OpenAPI + MCP over HTTP)',
  '',
  '  ww serve [--host 127.0.0.1] [--port 8787] [--read-only] [--allow-raw]',
  '           [--no-mcp] [--rate-limit 120] [--quiet]',
  '  ww serve --show-key              print the API key and exit',
  '',
  'Requests need Authorization: Bearer <key> (stored in $WW_HOME/api-key, or set WW_API_KEY).',
  'Docs: http://127.0.0.1:8787/docs   Sign in first with "ww login".',
].join('\n');

const err = (msg) => process.stderr.write(`${msg}\n`);

/** Resolves when the server listens; the process then stays alive until SIGINT/SIGTERM. */
export async function runServe(flags = {}, { env = process.env } = {}) {
  if (flags.help) {
    console.log(SERVE_HELP);
    return null;
  }
  const { key, source, created, file } = loadOrCreateApiKey({ env });
  if (flags['show-key']) {
    console.log(key);
    if (source === 'env') err('(from WW_API_KEY)');
    return null;
  }

  const hostExplicit = typeof flags.host === 'string';
  const host = hostExplicit ? flags.host : DEFAULT_HOST;
  const port = flags.port === undefined ? DEFAULT_PORT : Number(flags.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('--port must be a number between 0 and 65535');
  const rateLimit = flags['rate-limit'] === undefined ? DEFAULT_RATE_LIMIT : Number(flags['rate-limit']);
  if (!Number.isInteger(rateLimit) || rateLimit < 0) throw new Error('--rate-limit must be a number of requests per minute (0 = off)');
  const warning = checkBindHost(host, { explicit: hostExplicit });

  const server = createApiServer({
    apiKey: key,
    readOnly: Boolean(flags['read-only']),
    allowRaw: Boolean(flags['allow-raw']),
    mcp: !flags['no-mcp'],
    rateLimit,
    version: VERSION,
    log: flags.quiet ? () => {} : (line) => err(`ww-api: ${line}`),
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const addr = server.address();
  const shown = addr.family === 'IPv6' ? `[${addr.address}]` : addr.address;
  const base = `http://${shown}:${addr.port}`;

  if (warning) err(warning);
  if (created) err(`Created API key (stored in ${file}, shown only now; later: ww serve --show-key):\n  ${key}`);
  err(
    [
      `WeightWatchers API listening on ${base}`,
      `  ${server.exposedTools.length} tools${flags['read-only'] ? ' (read-only)' : ''}${flags['allow-raw'] ? ', raw ww_api_call enabled' : ''}${env.WW_ALLOW_RAW_WRITES === '1' && flags['allow-raw'] ? ' (raw writes allowed)' : ''}`,
      `  docs ${base}/docs  spec ${base}/openapi.json${flags['no-mcp'] ? '' : `  mcp ${base}/mcp`}`,
      `  key from ${source === 'env' ? 'WW_API_KEY' : file}`,
    ].join('\n')
  );

  // A stray rejection or exception must not take the server down.
  process.on('unhandledRejection', (e) => err(`ww-api: unhandled rejection: ${e?.message ?? e}`));
  process.on('uncaughtException', (e) => err(`ww-api: uncaught exception: ${e?.message ?? e}`));

  const stop = () => {
    server.close(() => process.exit(0));
    server.closeAllConnections?.();
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  return server;
}

/** Minimal flag parser for the standalone entry (same rules as bin/ww.js). */
export function parseFlags(args) {
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) throw new Error(`Unexpected argument: ${a}`);
    const next = args[i + 1];
    if (next === undefined || next.startsWith('--')) flags[a.slice(2)] = true;
    else {
      flags[a.slice(2)] = next;
      i++;
    }
  }
  return flags;
}
