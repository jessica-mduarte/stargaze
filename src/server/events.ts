import type { Scope } from '../core/project.js';
import type { SessionEvent as SessionChange } from '../stargaze/session.js';
import type { Handler } from './router.js';

/** What the browser receives: the parts of the model to fetch again. */
export interface ChangedEvent {
  type: 'changed';
  scopes: Scope[];
}

/** What the browser receives about a lane's session: new entries and state changes. */
export interface SessionStreamEvent {
  type: 'session';
  lane: string;
  event: SessionChange;
}

/** Browsers reconnect after this many milliseconds when the stream drops. */
const RETRY_MS = 2000;

/**
 * `GET /api/events`: a Server-Sent Events stream of model invalidations. A comment line
 * is sent every `keepAliveMs` so proxies and browsers keep the connection open.
 */
export function eventsHandler(
  subscribe: (listener: (scopes: Scope[]) => void) => () => void,
  keepAliveMs = 25_000,
  subscribeSessions?: (listener: (lane: string, event: SessionChange) => void) => () => void,
): Handler {
  return ({ req, res }) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
    });
    res.write(`retry: ${RETRY_MS}\n: connected\n\n`);

    const unsubscribe = subscribe((scopes) => {
      const event: ChangedEvent = { type: 'changed', scopes };
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    });
    const unsubscribeSession = subscribeSessions?.((lane, event) => {
      const message: SessionStreamEvent = { type: 'session', lane, event };
      res.write(`data: ${JSON.stringify(message)}\n\n`);
    });
    const keepAlive = setInterval(() => res.write(': keep-alive\n\n'), keepAliveMs);

    const stop = () => {
      clearInterval(keepAlive);
      unsubscribe();
      unsubscribeSession?.();
    };
    req.once('close', stop);
    res.once('close', stop);
  };
}
