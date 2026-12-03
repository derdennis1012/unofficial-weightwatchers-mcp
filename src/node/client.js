/** WeightWatchers client with the Node defaults: file storage in $WW_HOME, system credential store. */

import { WeightWatchers as CoreClient } from '../core/client.js';
import { Auth } from './auth.js';

export class WeightWatchers extends CoreClient {
  /** @param {ConstructorParameters<typeof CoreClient>[0]} [o] */
  constructor({ auth, env = process.env, storage, keychain, region, fetchImpl, onSessionChange, warn, ...rest } = {}) {
    const f = fetchImpl ?? ((...args) => globalThis.fetch(...args));
    super({
      ...rest,
      fetchImpl: f,
      auth: auth ?? new Auth({ fetchImpl: f, env, region, storage, keychain, onSessionChange, ...(warn ? { warn } : {}) }),
    });
  }
}
