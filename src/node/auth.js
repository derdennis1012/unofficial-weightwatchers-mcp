/** Auth for Node programs: session in $WW_HOME/auth.json and the system credential store, unless you pass your own. */

import { Auth as CoreAuth } from '../core/auth.js';
import { FileStorage } from './file-storage.js';
import { createKeychain } from './keychain.js';

export class Auth extends CoreAuth {
  /** @param {ConstructorParameters<typeof CoreAuth>[0]} [o] */
  constructor({ env = process.env, storage, keychain, ...rest } = {}) {
    super({ env, storage: storage ?? new FileStorage({ env }), keychain: keychain ?? createKeychain(), ...rest });
  }

  /** Path of the session file when the storage is a file, otherwise null. */
  get file() {
    return this.storage.file ?? null;
  }

  async status() {
    const s = await super.status();
    return this.file ? { ...s, file: this.file } : s;
  }
}
