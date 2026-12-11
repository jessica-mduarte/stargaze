import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

/** Header the dashboard page sends its session token in. */
export const TOKEN_HEADER = 'x-stargaze-token';
/** Name of the `<meta>` tag that carries the token into the page. */
export const TOKEN_META = 'stargaze-token';

/** Methods that only read; every other method must pass the guard. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** A new random token for one server run. */
export function createSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * True when a state-changing request comes from the dashboard page itself: it carries
 * the session token and an `Origin` equal to the server's own origin. Reading requests
 * always pass.
 */
export function isAllowedRequest(req: IncomingMessage, token: string, ownOrigin: string): boolean {
  if (SAFE_METHODS.has(req.method ?? 'GET')) return true;
  const origin = req.headers.origin;
  const sent = req.headers[TOKEN_HEADER];
  if (origin !== ownOrigin || typeof sent !== 'string') return false;
  const expected = Buffer.from(token);
  const actual = Buffer.from(sent);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Adds the token to the page as `<meta name="stargaze-token" content="…">`. */
export function injectToken(html: string, token: string): string {
  const tag = `<meta name="${TOKEN_META}" content="${token}" />`;
  return html.includes('</head>') ? html.replace('</head>', `    ${tag}\n  </head>`) : tag + html;
}

/**
 * True when the `Host` header names this server on the loopback interface. This blocks
 * DNS rebinding, where a foreign domain is pointed at 127.0.0.1 to read the dashboard.
 */
export function isAllowedHost(req: IncomingMessage, port: number): boolean {
  const host = req.headers.host?.toLowerCase();
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}
