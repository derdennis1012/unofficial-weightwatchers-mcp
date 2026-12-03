/** Node entry: everything from the platform-neutral part plus file storage and the system keychain. */

import type { Auth as CoreAuth, AuthOptions, Keychain, SessionStorage, Session } from './web.js';

export * from './web.js';

/** Session in a JSON file (mode 600, directory mode 700). Default of the CLI: `$WW_HOME/auth.json`. */
export class FileStorage implements SessionStorage {
  constructor(options?: { file?: string; env?: Record<string, string | undefined> });
  readonly file: string;
  readonly sync: true;
  readonly label: string;
  load(): Session | null;
  save(session: Session | null): void;
  clear(): void;
}

/** System credential store: macOS Keychain, Linux secret-tool, Windows Credential Manager. */
export function createKeychain(options?: { platform?: string; service?: string }): Keychain & { name: string; supported: boolean };
