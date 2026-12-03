/** Account tools: sign-in state and the local sign-in page. */

import { z } from 'zod';
import { startLocalLogin, openInBrowser } from '../login/local.js';
import { defineTool } from './util.js';

/** At most one pending sign-in page at a time. */
let pending = null;

export const tools = [
  defineTool({
    name: 'ww_status',
    kind: 'read',
    description:
      'Shows whether a WeightWatchers sign-in is stored: member, region, when the token expires, whether a session is stored and where an unattended re-login would get the password from (env, keychain or none). Never returns the token or the password.',
    schema: z.object({}),
    handler: async (_a, ww) => ww.auth.status(),
  }),
  defineTool({
    name: 'ww_login',
    kind: 'update',
    description:
      'Starts a sign-in without the terminal: opens a page on this computer (127.0.0.1, protected by a random key) in the default browser, where the user types e-mail and password. The password never passes through the chat. It is only stored, in the system credential store, if the user ticks the box. Returns right away; afterwards call ww_status to confirm. Use this when ww_status shows no sign-in or the session has expired.',
    schema: z.object({}),
    handler: async (_a, ww) => {
      pending?.close();
      const login = await startLocalLogin({ auth: ww.auth });
      pending = login;
      login.result.then(
        () => {
          if (pending === login) pending = null;
        },
        () => {
          if (pending === login) pending = null;
        }
      );
      const opened = openInBrowser(login.url);
      return {
        opened,
        url: login.url,
        next: opened
          ? 'A page opened in the browser. Ask the user to sign in there, then call ww_status.'
          : 'Ask the user to open this url in their browser and sign in, then call ww_status.',
      };
    },
  }),
];
