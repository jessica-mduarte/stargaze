import { createContext } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { LiveData, type Connection, type Entry, type LaneSession } from './live';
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

/** Like `useApi`, but keeps the last data while the response for another path loads. */
export function useLatest<T>(path: string): { data: T | undefined; error: string | undefined } {
  const { data, error } = useApi<T>(path);
  const last = useRef<T | undefined>(undefined);
  if (data) last.current = data;
  return { data: last.current, error };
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

/** The lanes with their sessions, kept up to date from `session` events. */
export function useLanes(): LaneSession[] | undefined {
  const live = useLive();
  const [lanes, setLanes] = useState(live.lanes);
  useEffect(() => {
    setLanes(live.lanes);
    return live.onLanes(() => setLanes(live.lanes));
  }, [live]);
  return lanes;
}

/** The lane whose conversation is shown. */
export const LaneContext = createContext<string | null>(null);

/** The lane of `LaneContext`; the first one without it, or once that lane was removed. */
export function useLane(): LaneSession | undefined {
  const id = useContext(LaneContext);
  const lanes = useLanes();
  return lanes?.find((lane) => lane.id === id) ?? lanes?.[0];
}

/** That lane's session. */
export function useSession(): SessionSnapshot | undefined {
  return useLane()?.session;
}

/** The address of an action on that lane's session. */
export function useSessionPath(): (action: string) => string {
  const lane = useLane()?.id ?? '';
  return (action) => `/api/session/${encodeURIComponent(lane)}/${action}`;
}
