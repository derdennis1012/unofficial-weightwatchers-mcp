/**
 * API key of the HTTP API: generated once, stored in $WW_HOME/api-key (mode 600), overridable with
 * WW_API_KEY. Compared in constant time.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { configDir } from '../node/paths.js';

export const apiKeyFile = (env = process.env) => path.join(configDir(env), 'api-key');

/** Keys shorter than this are refused (also for the env override). */
const MIN_KEY_LENGTH = 16;

/**
 * Returns `{ key, source, created, file }`; source is 'env' or 'file'. `created` is true only when
 * this call generated the key, so the caller can print it once.
 */
export function loadOrCreateApiKey({ env = process.env, file = apiKeyFile(env) } = {}) {
  const fromEnv = env.WW_API_KEY?.trim();
  if (fromEnv) {
    if (fromEnv.length < MIN_KEY_LENGTH) throw new Error(`WW_API_KEY must be at least ${MIN_KEY_LENGTH} characters`);
    return { key: fromEnv, source: 'env', created: false, file };
  }
  try {
    const stored = fs.readFileSync(file, 'utf8').trim();
    if (stored.length >= MIN_KEY_LENGTH) return { key: stored, source: 'file', created: false, file };
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const key = `wwk_${crypto.randomBytes(32).toString('base64url')}`;
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${key}\n`, { mode: 0o600 });
  fs.renameSync(tmp, file);
  return { key, source: 'file', created: true, file };
}

const digest = (v) => crypto.createHash('sha256').update(String(v)).digest();

/** Constant-time comparison (hashing first makes the lengths equal). */
export function keyMatches(given, expected) {
  if (typeof given !== 'string' || !given) return false;
  return crypto.timingSafeEqual(digest(given), digest(expected));
}

/** The key from `Authorization: Bearer <key>`, or null. */
export function bearerToken(header) {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? '');
  return m ? m[1] : null;
}
