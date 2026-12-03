/** Config directory of the CLI and the file storage. Read at call time, so tests can change WW_HOME. */

import os from 'node:os';
import path from 'node:path';

/** Config directory: $WW_HOME or ~/.weightwatchers. */
export function configDir(env = process.env) {
  return env.WW_HOME || path.join(os.homedir(), '.weightwatchers');
}

export function authFile(env = process.env) {
  return path.join(configDir(env), 'auth.json');
}
