/**
 * Error classes of the library. All carry a stable string `code`, so callers (HTTP handlers, queues)
 * can branch without parsing messages. None of them ever contains a token or a password.
 *
 *   WWError       base class
 *   WWAuthError   sign-in problems; `code` is "auth_failed" (wrong credentials, WW refused) or
 *                 "login_required" (no usable session and no credentials to renew it)
 *   WWApiError    the WW API answered with a non-2xx status; has `status`, `body`, `url`;
 *                 `code` is "unauthorized", "forbidden", "not_found", "rate_limited", "upstream_error" or "http_error"
 */

export class WWError extends Error {
  /**
   * @param {string} message
   * @param {string} [code]
   */
  constructor(message, code = 'error') {
    super(message);
    this.name = 'WWError';
    this.code = code;
  }
}

export class WWAuthError extends WWError {
  /**
   * @param {string} message
   * @param {'auth_failed'|'login_required'} [code]
   */
  constructor(message, code = 'auth_failed') {
    super(message, code);
    this.name = 'WWAuthError';
  }
}

/** Machine-readable code for an HTTP status. */
export function apiErrorCode(status) {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'upstream_error';
  return 'http_error';
}

export class WWApiError extends WWError {
  /**
   * @param {number} status  HTTP status of the WW API
   * @param {unknown} body   response text
   * @param {string} url     path of the request (no query string, no host secrets)
   */
  constructor(status, body, url) {
    super(`HTTP ${status} from ${url}${body ? `: ${String(body).slice(0, 200)}` : ''}`, apiErrorCode(status));
    this.name = 'WWApiError';
    this.status = status;
    this.body = body;
    this.url = url;
  }
}

/** Earlier names, kept so existing imports keep working. */
export { WWApiError as WwError, WWAuthError as AuthError };
