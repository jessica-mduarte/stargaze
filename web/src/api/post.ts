/*
 * State-changing requests from the page. The server accepts them only with the session
 * token it put into the page's `<meta name="stargaze-token">` (and the page's own Origin,
 * which the browser sends).
 */

const TOKEN_META = 'stargaze-token';
const TOKEN_HEADER = 'X-Stargaze-Token';

/** POSTs `body` as JSON and returns the JSON answer; throws with the server's message. */
export async function postJson<T>(path: string, body: unknown): Promise<T> {
  const token =
    document.querySelector<HTMLMetaElement>(`meta[name="${TOKEN_META}"]`)?.content ?? '';
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [TOKEN_HEADER]: token },
    body: JSON.stringify(body),
  });
  const answer = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(answer.error ?? `Request failed (${response.status})`);
  return answer as T;
}
