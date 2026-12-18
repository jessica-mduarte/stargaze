import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { LiveData, type Connection, type Entry } from './live';
import type { SessionSnapshot } from './types';

export const LiveContext = createContext<LiveData | null>(null);

export function useLive(): LiveData {
  const live = useContext(LiveContext);
  if (!live) throw new Error('useApi needs a <LiveContext.Provider>');
  return live;
}

/** The API response at `path`, fetched again whenever the server says it changed. */
export function useApi<T>(path: string): Entry<T> {
  const live = useLive();
  const [entry, setEntry] = useState<Entry<T>>(() => live.get<T>(path));
  useEffect(() => {
    setEntry(live.get<T>(path));
    return live.subscribe(path, () => setEntry(live.get<T>(path)));
  }, [live, path]);
  return entry;
}

/** Whether the live update stream is connected. */
export function useConnection(): Connection {
  const live = useLive();
  const [connection, setConnection] = useState(live.connection);
  useEffect(() => {
    setConnection(live.connection);
    return live.onConnection(() => setConnection(live.connection));
  }, [live]);
  return connection;
}

/** The dashboard session, kept up to date from `session` events. */
export function useSession(): SessionSnapshot | undefined {
  const live = useLive();
  const [session, setSession] = useState(live.session);
  useEffect(() => {
    setSession(live.session);
    return live.onSession(() => setSession(live.session));
  }, [live]);
  return session;
}
