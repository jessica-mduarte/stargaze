import { describe, expect, test } from 'vitest';
import { isAffected, LiveData } from './live';
import type { Scope, SessionChange, SessionEntry, SessionSnapshot, SessionState } from './types';

describe('isAffected', () => {
  test.each<[string, Scope[], boolean]>([
    ['/api/project', ['history'], true],
    ['/api/project-health', ['specs'], true],
    ['/api/project-health', ['change:add-login'], true],
    ['/api/changes/add-login', ['change:add-login'], true],
    ['/api/changes/add-login', ['change:add-search'], false],
    ['/api/changes/add-login', ['*'], true],
    // The phase and gates in a change response follow its reviews and gate skips.
    ['/api/changes/add-login', ['reviews:add-login'], true],
    ['/api/changes/add-login', ['gates:add-login'], true],
    ['/api/changes/add-login', ['gates:add-search'], false],
    ['/api/gates', ['gates'], true],
    ['/api/models/defaults', ['models'], true],
    ['/api/models/defaults', ['gates'], false],
    ['/api/gates', ['gates:add-login'], false],
    ['/api/priorities', ['priorities'], true],
    ['/api/priorities', ['groups'], true],
    ['/api/priorities', ['requests'], false],
    ['/api/changes/add-login/reviews', ['reviews:add-login'], true],
    ['/api/changes/add-login/reviews', ['change:add-login'], true],
    ['/api/changes/add-login/reviews', ['reviews:add-search'], false],
    ['/api/changes/add-login/reviews', ['specs'], false],
    ['/api/history/2026-11-02-add-signup/reviews', ['history'], true],
    ['/api/changes/add-login/log', ['log:add-login'], true],
    ['/api/changes/add-login/log', ['log:add-search'], false],
    ['/api/changes/add-login/log', ['change:add-login'], false],
    ['/api/changes/add-login', ['log:add-login'], false],
    ['/api/changes/add-login/reviews', ['log:add-login'], false],
    ['/api/history/2026-11-02-add-signup/log', ['history'], true],
    ['/api/logs', ['log:add-search'], true],
    ['/api/logs?q=routes.ts&change=add-login', ['log:add-search'], true],
    ['/api/logs?q=x', ['history'], true],
    ['/api/usage', ['usage'], true],
    ['/api/usage?change=add-login', ['history'], true],
    ['/api/usage', ['log:add-login'], false],
    ['/api/logs?q=x', ['change:add-login'], false],
    ['/api/specs', ['log:add-login'], false],
    ['/api/documents?path=openspec/changes/add-login/design.md', ['reviews:add-login'], false],
    ['/api/specs', ['specs'], true],
    ['/api/specs', ['change:add-login'], true],
    ['/api/specs', ['history'], false],
    ['/api/history', ['history'], true],
    ['/api/history/2026-11-02-add-signup', ['history'], true],
    ['/api/history', ['change:add-login'], false],
    ['/api/documents?path=openspec%2Fchanges%2Fadd-login%2Fdesign.md', ['change:add-login'], true],
    ['/api/documents?path=openspec/changes/add-login/design.md', ['change:other'], false],
    ['/api/documents?path=openspec/changes/archive/x/tasks.md', ['history'], true],
    ['/api/documents?path=openspec/changes/archive/x/tasks.md', ['change:archive'], false],
    ['/api/documents?path=openspec/specs/user-auth/spec.md', ['specs'], true],
    ['/api/documents?path=openspec/config.yaml', ['specs'], true],
    ['/api/health', ['specs'], false],
    ['/api/groups', ['groups'], true],
    ['/api/groups/v1', ['groups'], true],
    ['/api/groups', ['change:add-login'], false],
    ['/api/groups', ['history'], false],
    ['/api/groups/v1', ['specs'], false],
    ['/api/project', ['groups'], true],
    ['/api/changes/add-login', ['groups'], true],
    ['/api/history/2026-11-02-add-signup', ['groups'], true],
    ['/api/history', ['groups'], false],
    ['/api/history/2026-11-02-add-signup/reviews', ['groups'], false],
    ['/api/changes/add-login/reviews', ['groups'], false],
    ['/api/changes/add-login/log', ['groups'], false],
  ])('%s with %j → %s', (path, scopes, expected) => {
    expect(isAffected(path, scopes)).toBe(expected);
  });
});

describe('LiveData', () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
  }

  test('only the latest response for a path is kept', async () => {
    const pending = [deferred<unknown>(), deferred<unknown>()];
    let index = 0;
    const live = new LiveData({ fetchJson: () => pending[index++]!.promise });
    live.subscribe('/api/project', () => {});
    live.refetch(() => true);
    pending[1]!.resolve('new');
    pending[0]!.resolve('old');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(live.get('/api/project').data).toBe('new');
  });

  test('errors keep the last good data', async () => {
    let fail = false;
    const live = new LiveData({
      fetchJson: async () => {
        if (fail) throw new Error('boom');
        return 'good';
      },
    });
    live.subscribe('/api/specs', () => {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    fail = true;
    live.refetch(() => true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(live.get('/api/specs')).toEqual({ data: 'good', error: 'boom', loading: false });
  });

  test('paths nobody watches are not fetched; a returning watcher fetches again', async () => {
    const calls: string[] = [];
    const live = new LiveData({ fetchJson: async (path) => calls.push(path) });
    const stop = live.subscribe('/api/specs', () => {});
    stop();
    live.refetch(() => true);
    expect(calls).toEqual(['/api/specs']);
    live.subscribe('/api/specs', () => {});
    expect(calls).toEqual(['/api/specs', '/api/specs']);
  });
});

describe('session', () => {
  const snapshot = (
    entries: SessionEntry[] = [],
    state: SessionState = 'ready',
  ): SessionSnapshot => ({
    state,
    sessionId: null,
    agent: null,
    model: null,
    agentVersion: null,
    permissionMode: null,
    startedAt: null,
    cost: null,
    usage: null,
    reason: null,
    waiting: 0,
    entries,
  });
  const text = (seq: number, value: string): SessionEntry => ({
    seq,
    at: '',
    kind: 'assistant',
    text: value,
  });

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  function setup(initial: SessionSnapshot) {
    let source!: {
      onopen: ((e: Event) => void) | null;
      onmessage: ((e: MessageEvent<string>) => void) | null;
      onerror: ((e: Event) => void) | null;
      close(): void;
    };
    let response = initial;
    let loads = 0;
    let lanes = ['lane-1'];
    const live = new LiveData({
      connect: () => (source = { onopen: null, onmessage: null, onerror: null, close() {} }),
      fetchJson: async (path) => {
        if (path === '/api/lanes') return { lanes: lanes.map((id) => ({ id, agent: null })) };
        loads++;
        return response;
      },
    });
    live.start();
    const send = (event: SessionChange, lane = 'lane-1') =>
      source.onmessage?.(
        new MessageEvent('message', { data: JSON.stringify({ type: 'session', lane, event }) }),
      );
    return {
      live,
      send,
      source: () => source,
      loads: () => loads,
      setResponse: (next: SessionSnapshot) => (response = next),
      setLanes: (next: string[]) => (lanes = next),
      changed: (scopes: Scope[]) =>
        source.onmessage?.(
          new MessageEvent('message', { data: JSON.stringify({ type: 'changed', scopes }) }),
        ),
    };
  }

  test('entries append in order; repeats and older ones are ignored; updates replace', async () => {
    const { live, send } = setup(snapshot([text(1, 'a')]));
    live.onLanes(() => {});
    await new Promise((resolve) => setTimeout(resolve));
    send({ type: 'entry', entry: text(2, 'b') });
    send({ type: 'entry', entry: text(2, 'b again') });
    send({ type: 'entry', entry: text(1, 'old') });
    send({ type: 'entry', entry: text(3, 'c') });
    send({ type: 'update', entry: text(2, 'B') });
    expect(
      live.lanes![0]!.session.entries.map((entry) => (entry as { text: string }).text),
    ).toEqual(['a', 'B', 'c']);
  });

  test('a state change keeps the entries; a new start clears them', async () => {
    const { live, send } = setup(snapshot([text(1, 'a')], 'stopped'));
    live.onLanes(() => {});
    await new Promise((resolve) => setTimeout(resolve));
    const rest: Omit<SessionSnapshot, 'entries'> = { ...snapshot([], 'stopped') };
    delete (rest as Partial<SessionSnapshot>).entries;
    send({ type: 'state', snapshot: { ...rest, cost: 0.5 } });
    expect(live.lanes![0]!.session).toMatchObject({ cost: 0.5, entries: [text(1, 'a')] });
    send({ type: 'state', snapshot: { ...rest, state: 'starting' } });
    expect(live.lanes![0]!.session.entries).toEqual([]);
    send({ type: 'entry', entry: text(7, 'new session') });
    expect(live.lanes![0]!.session.entries).toEqual([text(7, 'new session')]);
  });

  test('events before the first load are ignored; a reconnect reloads the transcript', async () => {
    const { live, send, source, loads, setResponse } = setup(snapshot([text(1, 'a')]));
    send({ type: 'entry', entry: text(2, 'early') });
    expect(live.lanes).toBeUndefined();
    live.onLanes(() => {});
    await new Promise((resolve) => setTimeout(resolve));
    expect(loads()).toBe(1);
    setResponse(snapshot([text(1, 'a'), text(2, 'b'), text(3, 'c')]));
    source().onerror?.(new Event('error'));
    source().onopen?.(new Event('open'));
    await new Promise((resolve) => setTimeout(resolve));
    expect(loads()).toBe(2);
    expect(live.lanes![0]!.session.entries).toHaveLength(3);
  });

  test('an event reaches only its own lane; a change of the lanes loads them again', async () => {
    const { live, send, setLanes, changed } = setup(snapshot([text(1, 'a')]));
    live.onLanes(() => {});
    await settle();
    setLanes(['lane-1', 'lane-2']);
    changed(['lanes']);
    await settle();
    send({ type: 'entry', entry: text(2, 'b') }, 'lane-2');
    send({ type: 'entry', entry: text(2, 'nobody') }, 'lane-9');
    expect(live.lanes!.map(({ id, session }) => [id, session.entries.length])).toEqual([
      ['lane-1', 1],
      ['lane-2', 2],
    ]);
  });

  test('an event that arrives while the lanes load is not lost', async () => {
    const { live, send } = setup(snapshot([text(1, 'a')]));
    live.onLanes(() => {});
    send({ type: 'entry', entry: text(1, 'a') });
    send({ type: 'entry', entry: text(2, 'b') });
    await settle();
    expect(live.lanes![0]!.session.entries).toEqual([text(1, 'a'), text(2, 'b')]);
  });
});

test("a delegated request's progress follows the tasks of its change", () => {
  expect(isAffected('/api/requests', ['change:add-login'])).toBe(true);
  expect(isAffected('/api/requests?change=add-login', ['change:add-login'])).toBe(true);
  expect(isAffected('/api/requests', ['reviews:add-login'])).toBe(false);
  expect(isAffected('/api/agent', ['change:add-login'])).toBe(false);
});
