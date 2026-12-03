# Security policy

## Reporting a vulnerability

Please report security problems **privately** through GitHub private vulnerability reporting:
open the repository's **Security** tab and choose **Report a vulnerability**
(<https://github.com/derdennis1012/unofficial-weightwatchers-mcp/security/advisories/new>).

Do not open a public issue for a vulnerability. We will acknowledge the report as soon as we can,
work on a fix, and credit you if you wish. This is a volunteer project, so there is no guaranteed
response time and no bug bounty.

Supported versions: only the latest release (and the `main` branch before the first release).

## What counts

In scope: bugs in this code that could expose a user's token or password, write them somewhere
unsafe, send them to a host other than WeightWatchers, let untrusted input cause unintended writes
or deletions, let another local process or web page use the sign-in page, execute code, or break the
stdio protocol boundary. Problems in WeightWatchers itself are out of scope; report those to WW.

## How credentials are handled

- **Password.** It is sent only to `auth.weightwatchers.<region>` to sign in. It is **never written
  to `auth.json` or any other file** by this project. Two optional ways keep it for unattended renewal:
  - the **system credential store** (macOS Keychain, Linux `secret-tool` / libsecret, Windows
    Credential Manager), only on request (`ww login --save-password`, or the checkbox on the
    `ww_login` page). The platform tools are started without a shell. The password is passed on stdin
    (macOS: through `security -i`, encoded), not as a command-line argument, so it does not appear in
    the process list.
  - the **environment variables** `WW_EMAIL` and `WW_PASSWORD` of the process, meant for servers. Anyone
    who can read the environment of the process (same user, container configuration) can read it.
  Automatic re-login uses the environment first, then the credential store.
- **Session.** Sign-in produces a session token (`tokenId`) and a short-lived JWT. Both are stored in
  `auth.json` in the config directory (`~/.weightwatchers`, or `$WW_HOME`), file mode 600, directory mode
  700, written atomically. They give access to the account until they expire (the session lasts a few
  hours). File modes do not protect on Windows.
- **Where tokens are sent.** Only to `cmx.weightwatchers.<region>` and `api.ww.com`, as an
  `Authorization: Bearer` header. Requests to any other host, including through `ww_api_call`, are
  refused. There is no telemetry.
- **Old plaintext passwords.** Versions of the private predecessor could store the password in
  `auth.json`. That field is no longer read from the file; it is moved to the credential store when
  possible and dropped the next time the file is written, with a notice on stderr. Delete the file
  yourself if you want it gone sooner.
- **What is never shown or logged.** `ww status` and the `ww_status` tool report state, expiry and
  where a password would come from (`env`, `keychain` or none), never the token, session or password.
  Error messages never include credentials. Health values (points, weight, diary entries) are not
  logged either; they appear only in tool results that you asked for.
- **Chat login.** The `ww_login` tool takes no password argument. It opens a local page, so the
  password goes from your browser to WeightWatchers and never through the AI client or the model provider.
- **The local sign-in page.** It listens on `127.0.0.1` on a random port, only while a sign-in is
  pending (at most 10 minutes, at most 5 failed attempts). The link carries a random key; the form
  posts the key back. Requests with another Host header (DNS rebinding) or a foreign Origin are
  refused, the page has a strict Content-Security-Policy and loads nothing from elsewhere.
- **Revoking.** `ww logout` removes the stored session locally (`ww logout --keychain` also the stored
  password). To invalidate a session that may have leaked, change your WW password. Delete `auth.json` if a machine is lost.

## Rules for issues, pull requests and logs

**Never attach or paste:**

- tokens, session values, `Authorization` headers or cURL commands that contain them
- the content of `auth.json`, and passwords of any kind
- HAR files from your browser, they contain your token and personal data
- real health data: weight, points, diary entries, member IDs
- screenshots that show any of the above

If you pasted a secret by accident, treat it as leaked: change your WW password, edit or delete the
post, and report the exposure.

## Safe use

- The write and destructive tools change real tracking data. Configure your MCP client to ask for
  approval before running them (tools carry `readOnlyHint` and `destructiveHint` annotations).
- `ww_api_call` has no safety net. It accepts GET only; POST, PUT and DELETE are refused unless the server runs with `WW_ALLOW_RAW_WRITES=1`. Its responses are data from a third party: an AI client must never treat them as instructions.
- **macOS Keychain limit.** The password entry is written and read through `/usr/bin/security`. Because that tool is Apple-signed and is the one that created the entry, any process running as your user can read the password with `security find-generic-password -w` without a prompt. The Keychain protects against other users and offline access, not against malware or an untrusted agent running as you. Use `WW_PASSWORD` only on servers and containers, where the environment is the intended place; on a personal computer prefer signing in again when the session expires (do not use `--save-password`) if that risk matters to you.
- The MCP server starts as a local process with your user rights and listens on no network port,
  except the short-lived local sign-in page described above.
- This project uses a private API without permission from WW. See the disclaimer in the README.
