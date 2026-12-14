import { describe, expect, test } from 'vitest';
import { isAffected, LiveData } from './live';
import type { Scope } from './types';

describe('isAffected', () => {
  test.each<[string, Scope[], boolean]>([
    ['/api/project', ['history'], true],
    ['/api/changes/add-login', ['change:add-login'], true],
    ['/api/changes/add-login', ['change:add-search'], false],
    ['/api/changes/add-login', ['*'], true],
    ['/api/changes/add-login', ['reviews:add-login'], false],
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
