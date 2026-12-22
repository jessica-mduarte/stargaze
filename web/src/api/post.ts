/*
 * State-changing requests from the page. The server accepts them only with the session
 * token it put into the page's `<meta name="stargaze-token">` (and the page's own Origin,
 * which the browser sends).
 */

const TOKEN_META = 'stargaze-token';
const TOKEN_HEADER = 'X-Stargaze-Token';

/** A refused POST: the server's message, plus its status and the whole error body. */
export class PostError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** POSTs `body` as JSON and returns the JSON answer; throws a PostError with the server's message. */
export async function postJson<T>(path: string, body: unknown): Promise<T> {
  const token =
    document.querySelector<HTMLMetaElement>(`meta[name="${TOKEN_META}"]`)?.content ?? '';
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [TOKEN_HEADER]: token },
    body: JSON.stringify(body),
  });
  const answer = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message =
      typeof answer.error === 'string' ? answer.error : `Request failed (${response.status})`;
    throw new PostError(message, response.status, answer);
  }
  return answer as T;
}
