/**
 * Platform-neutral entry (`unofficial-weightwatchers-mcp/web`; also what bundlers get for the
 * "browser", "worker", "workerd" and "edge-light" conditions). It imports no node:* module.
 * Sessions live in the `storage` you pass (default: memory); there is no file or keychain default.
 *
 * Note: the WW API sends no CORS headers, so this does not work in a browser page. It is for edge
 * runtimes (Cloudflare Workers, Vercel Edge, Deno) and for bundlers that must not choke on node:fs.
 */

import './api/index.js';

export { WeightWatchers } from './core/client.js';
export { Auth, inspectJwt, NO_KEYCHAIN } from './core/auth.js';
export { WWError, WWAuthError, WWApiError, AuthError, WwError } from './core/errors.js';
export { MemoryStorage } from './core/storage.js';
export { REGIONS, DEFAULT_REGION, normalizeRegion, today } from './core/config.js';
export { VERSION } from './core/version.js';
export { TIME_OF_DAY, SOURCE_PATHS, DEFAULT_PROGRAM } from './api/index.js';
