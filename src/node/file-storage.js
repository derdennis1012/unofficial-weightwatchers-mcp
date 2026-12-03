/**
 * File storage for the session: $WW_HOME/auth.json (default ~/.weightwatchers), directory mode 700,
 * file mode 600, written atomically. This is what the CLI and the MCP server use.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { authFile } from './paths.js';

export class FileStorage {
  /**
   * @param {object} [o]
   * @param {string} [o.file]  path of the JSON file; default `$WW_HOME/auth.json`
   * @param {NodeJS.ProcessEnv} [o.env]
   */
  constructor({ file, env = process.env } = {}) {
    this.file = file ?? authFile(env);
  }

  get sync() {
    return true;
  }

  get label() {
    return this.file;
  }

  load() {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return null;
    }
  }

  save(data) {
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    try {
      fs.chmodSync(dir, 0o700); // mkdir leaves an existing directory as it was
    } catch {
      // not supported on this platform
    }
    const tmp = `${this.file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    try {
      fs.chmodSync(this.file, 0o600);
    } catch {
      // not supported on this platform
    }
  }

  clear() {
    fs.rmSync(this.file, { force: true });
  }
}
