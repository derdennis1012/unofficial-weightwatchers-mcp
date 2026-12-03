/**
 * Library entry point (`import { WeightWatchers } from 'unofficial-weightwatchers-mcp'`).
 *
 * Node defaults: without options the session is kept in $WW_HOME/auth.json (FileStorage) and the
 * system credential store is available. Pass `storage: new MemoryStorage()` (or your own storage) to
 * keep the file system out of it. Importing this module has no side effects.
 *
 * ./api/index.js installs the area methods onto the core class prototype; it is imported first so
 * the class is complete.
 */

import './api/index.js';

export { WeightWatchers } from './node/client.js';
export { Auth } from './node/auth.js';
export { FileStorage } from './node/file-storage.js';
export { createKeychain } from './node/keychain.js';
export { inspectJwt, NO_KEYCHAIN } from './core/auth.js';
export { WWError, WWAuthError, WWApiError, AuthError, WwError } from './core/errors.js';
export { MemoryStorage } from './core/storage.js';
export { REGIONS, DEFAULT_REGION, normalizeRegion, today } from './core/config.js';
export { VERSION } from './core/version.js';
export { TIME_OF_DAY, SOURCE_PATHS, DEFAULT_PROGRAM } from './api/index.js';
