/**
 * Session storage. The library keeps the WW session (never the password) in a storage object:
 *
 *   { load(): Session|null|Promise<Session|null>,
 *     save(session): void|Promise<void>,
 *     clear?(): void|Promise<void> }
 *
 * `load` is called when the session is needed, `save` after every sign-in and token renewal (the JWT
 * lives for minutes, the session for hours). Implement it on top of a database, a cookie, a KV store,
 * a secrets manager. A `Session` is plain JSON: { region, email, tokenId, jwt, memberId, jwtExpiresAt, savedAt }.
 * It grants access to the member's health data: encrypt it at rest.
 *
 * Shipped: MemoryStorage (here, no node modules) and FileStorage (`unofficial-weightwatchers-mcp`,
 * Node only, default for the CLI and the MCP server).
 */

/** Plain-JSON deep copy, so a storage never shares objects with the caller. */
const copy = (value) => (value == null ? null : JSON.parse(JSON.stringify(value)));

/** In-process storage. A fresh instance per user keeps sessions apart. */
export class MemoryStorage {
  #session;

  /** @param {object|null} [session]  initial session, for example one you loaded from your own database */
  constructor(session = null) {
    this.#session = copy(session);
  }

  /** Tells Auth that reads are synchronous and may be repeated freely. */
  get sync() {
    return true;
  }

  get label() {
    return 'memory';
  }

  load() {
    return copy(this.#session);
  }

  save(session) {
    this.#session = copy(session);
  }

  clear() {
    this.#session = null;
  }
}

/** Throws a helpful error if `storage` does not implement the interface. */
export function assertStorage(storage) {
  if (!storage || typeof storage.load !== 'function' || typeof storage.save !== 'function') {
    throw new TypeError('storage must be an object with load() and save(session) methods (see MemoryStorage).');
  }
  return storage;
}
