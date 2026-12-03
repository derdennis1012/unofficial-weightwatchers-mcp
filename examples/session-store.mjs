/**
 * A per-user session store for web backends. The WW session grants access to health data, so it is
 * encrypted (AES-256-GCM) before it reaches the database. The "database" here is a Map; replace
 * `db` with your own table (user id -> text column). The WW password is never stored.
 */

import crypto from 'node:crypto';

/** @param {Buffer} key 32 bytes, from your secrets manager */
export function createSessionStore(key, db = new Map()) {
  const seal = (data) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([c.update(JSON.stringify(data), 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
  };
  const open = (text) => {
    const raw = Buffer.from(text, 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8'));
  };

  return {
    /** A storage object for one user: pass it as `storage` to WeightWatchers. */
    forUser(userId) {
      return {
        async load() {
          const text = db.get(userId);
          return text ? open(text) : null;
        },
        async save(session) {
          if (session) db.set(userId, seal(session));
          else db.delete(userId);
        },
      };
    },
    has: (userId) => db.has(userId),
    db,
  };
}
