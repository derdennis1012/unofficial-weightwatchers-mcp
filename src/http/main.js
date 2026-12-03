#!/usr/bin/env node
/** Standalone entry for the local HTTP API (`ww-api`); same flags as `ww serve`. */

import { runServe, parseFlags } from './serve.js';

try {
  await runServe(parseFlags(process.argv.slice(2)));
} catch (err) {
  process.stderr.write(`ww-api: Error: ${err.message}\n`);
  process.exit(1);
}
