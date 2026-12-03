/**
 * Library entry point (`import { WeightWatchers } from 'unofficial-weightwatchers-mcp'`).
 *
 * client.js defines the class with the transport; ./api/index.js installs the area methods onto
 * its prototype. Loading ./api/index.js first guarantees the class is complete.
 */

import './api/index.js';

export { WeightWatchers, WwError } from './core/client.js';
export { Auth, AuthError, inspectJwt } from './core/auth.js';
export { createKeychain } from './core/keychain.js';
export { TIME_OF_DAY, SOURCE_PATHS, DEFAULT_PROGRAM } from './api/index.js';
