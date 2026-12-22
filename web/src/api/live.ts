import type {
  ChangedEvent,
  Scope,
  SessionChange,
  SessionSnapshot,
  SessionStreamEvent,
} from './types';

/*
 * Live data: one EventSource for the page, and a small cache of API responses keyed by
 * path. When the server reports changed scopes, every cached path those scopes affect is
 * fetched again; after a lost connection comes back, everything is fetched again.
 * The dashboard session is kept apart: its transcript is loaded once, then grows from
 * `session` events.
 */

/** The part of EventSource this module uses, so tests can pass a fake. */
export interface EventSourceLike {
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent<string>) => void) | null;
  onerror: ((event: Event) => void) | null;
  close(): void;
}

export type Connection = 'connecting' | 'live' | 'reconnecting';

export interface Entry<T = unknown> {
  data: T | undefined;
  error: string | undefined;
  loading: boolean;
}

export interface LiveOptions {
  connect?: () => EventSourceLike;
  fetchJson?: (path: string) => Promise<unknown>;
}

/** Does a change to `scopes` affect the API response at `path`? */
export function isAffected(path: string, scopes: readonly Scope[]): boolean {
  // The project and its health follow every file change.
  if (scopes.includes('*') || path === '/api/project' || path === '/api/project-health') {
    return true;
  }
  if (path === '/api/specs') {
    return scopes.some((scope) => scope === 'specs' || scope.startsWith('change:'));
  }
  if (path === '/api/agent' || path.startsWith('/api/requests')) return scopes.includes('requests');
  // Groups, and the group tags in change responses, follow the groups file and its members.
  if (path === '/api/groups' || path.startsWith('/api/groups/')) return scopes.includes('groups');
  if (path === '/api/history' || path.startsWith('/api/history/')) {
    const archivedChange = /^\/api\/history\/[^/?]+$/.test(path);
    return scopes.includes('history') || (archivedChange && scopes.includes('groups'));
  }
  // Review state changes with review files and with the plan files it covers.
  const reviews = /^\/api\/changes\/([^/?]+)\/reviews$/.exec(path);
  if (reviews) {
    const id = decodeURIComponent(reviews[1]!);
    return scopes.includes(`reviews:${id}`) || scopes.includes(`change:${id}`);
  }
  const log = /^\/api\/changes\/([^/?]+)\/log$/.exec(path);
  if (log) return scopes.includes(`log:${decodeURIComponent(log[1]!)}`);
  // The search covers every change's log, archived ones included.
  if (path === '/api/logs' || path.startsWith('/api/logs?')) {
    return scopes.some((scope) => scope === 'history' || scope.startsWith('log:'));
  }
  if (path === '/api/usage' || path.startsWith('/api/usage?')) {
    return scopes.includes('usage') || scopes.includes('history');
  }
  // A change's phase and gates follow its review state and gate skips too.
  const change = /^\/api\/changes\/([^/?]+)$/.exec(path);
  if (change) {
    const id = decodeURIComponent(change[1]!);
    return (
      scopes.includes(`change:${id}`) ||
      scopes.includes(`reviews:${id}`) ||
      scopes.includes(`gates:${id}`) ||
      scopes.includes('groups')
    );
  }
  if (path === '/api/gates') return scopes.includes('gates');
  // The work order lists the active changes, whose list `groups` also follows.
  if (path === '/api/priorities') {
    return scopes.includes('priorities') || scopes.includes('groups');
  }
  if (path.startsWith('/api/documents?')) {
    const file = new URLSearchParams(path.slice(path.indexOf('?'))).get('path') ?? '';
    if (/^openspec\/changes\/archive\//.test(file)) return scopes.includes('history');
    const inChange = /^openspec\/changes\/([^/]+)\//.exec(file);
    if (inChange) return scopes.includes(`change:${inChange[1]!}`);
    if (file.startsWith('openspec/specs/')) return scopes.includes('specs');
    return true;
  }
  return false;
}

async function defaultFetchJson(path: string): Promise<unknown> {
  const response = await fetch(path, { headers: { Accept: 'application/json' } });
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
  return body;
}

export class LiveData {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Map<string, Set<() => void>>();
  private readonly requests = new Map<string, number>();
  private readonly connectionListeners = new Set<() => void>();
  private readonly fetchJson: (path: string) => Promise<unknown>;
  private source: EventSourceLike | undefined;
  private lostConnection = false;
  private readonly sessionListeners = new Set<() => void>();
  connection: Connection = 'connecting';
  /** The dashboard session, once loaded. */
  session: SessionSnapshot | undefined;

  constructor(private readonly options: LiveOptions = {}) {
    this.fetchJson = options.fetchJson ?? defaultFetchJson;
  }

  /** Opens the event stream (once). */
  start(): void {
    if (this.source) return;
    const source = (this.options.connect ?? (() => new EventSource('/api/events')))();
    this.source = source;
    source.onopen = () => {
      const reconnected = this.lostConnection;
      this.lostConnection = false;
      this.setConnection('live');
      if (reconnected) {
        this.refetch(() => true);
        if (this.sessionListeners.size > 0) void this.loadSession();
      }
    };
    source.onerror = () => {
      this.lostConnection = true;
      this.setConnection('reconnecting');
    };
    source.onmessage = (message) => {
      let event: ChangedEvent | SessionStreamEvent;
      try {
        event = JSON.parse(message.data) as ChangedEvent | SessionStreamEvent;
      } catch {
        return;
      }
      if (event.type === 'changed') this.refetch((path) => isAffected(path, event.scopes));
      else if (event.type === 'session') this.applySession(event.event);
    };
  }

  stop(): void {
    this.source?.close();
    this.source = undefined;
  }

  get<T>(path: string): Entry<T> {
    return (this.entries.get(path) ?? {
      data: undefined,
      error: undefined,
      loading: true,
    }) as Entry<T>;
  }

  /**
   * Watches one path. The first watcher fetches it (again, if it was cached while nobody
   * watched, since it may be out of date). Returns an unsubscribe function.
   */
  subscribe(path: string, listener: () => void): () => void {
    let set = this.listeners.get(path);
    if (!set) {
      set = new Set();
      this.listeners.set(path, set);
    }
    set.add(listener);
    if (set.size === 1) void this.load(path);
    return () => {
      set.delete(listener);
    };
  }

  /** Watches the dashboard session; the first watcher loads it. */
  onSession(listener: () => void): () => void {
    this.sessionListeners.add(listener);
    if (this.sessionListeners.size === 1) void this.loadSession();
    return () => this.sessionListeners.delete(listener);
  }

  /** Loads the whole session, replacing what is kept. */
  async loadSession(): Promise<void> {
    try {
      this.session = (await this.fetchJson('/api/session')) as SessionSnapshot;
    } catch {
      return; // The next event or reconnect tries again.
    }
    this.notifySession();
  }

  /** Applies one `session` event to the kept session. */
  applySession(change: SessionChange): void {
    const session = this.session;
    if (!session) return; // Not loaded yet: the load brings it.
    if (change.type === 'state') {
      // A session starting again begins a new transcript.
      const restarted = change.snapshot.state === 'starting' && session.state !== 'starting';
      this.session = { ...change.snapshot, entries: restarted ? [] : session.entries };
    } else if (change.type === 'entry') {
      if (change.entry.seq <= (session.entries.at(-1)?.seq ?? 0)) return;
      this.session = { ...session, entries: [...session.entries, change.entry] };
    } else {
      this.session = {
        ...session,
        entries: session.entries.map((entry) =>
          entry.seq === change.entry.seq ? change.entry : entry,
        ),
      };
    }
    this.notifySession();
  }

  private notifySession(): void {
    for (const listener of this.sessionListeners) listener();
  }

  onConnection(listener: () => void): () => void {
    this.connectionListeners.add(listener);
    return () => this.connectionListeners.delete(listener);
  }

  /** Fetches again every watched path that `affected` selects. */
  refetch(affected: (path: string) => boolean): void {
    for (const [path, set] of this.listeners) {
      if (set.size > 0 && affected(path)) void this.load(path);
    }
  }

  private async load(path: string): Promise<void> {
    const request = (this.requests.get(path) ?? 0) + 1;
    this.requests.set(path, request);
    const previous = this.entries.get(path);
    this.update(path, { data: previous?.data, error: previous?.error, loading: true });
    let next: Entry;
    try {
      next = { data: await this.fetchJson(path), error: undefined, loading: false };
    } catch (error) {
      next = { data: previous?.data, error: (error as Error).message, loading: false };
    }
    // Only the latest request for a path may update it.
    if (this.requests.get(path) === request) this.update(path, next);
  }

  private update(path: string, entry: Entry): void {
    this.entries.set(path, entry);
    for (const listener of this.listeners.get(path) ?? []) listener();
  }

  private setConnection(connection: Connection): void {
    if (this.connection === connection) return;
    this.connection = connection;
    for (const listener of this.connectionListeners) listener();
  }
}
