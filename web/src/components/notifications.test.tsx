// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EventSourceLike } from '../api/live';
import type { ActiveChangeListItem, ChangedEvent, ProjectResponse } from '../api/types';
import { App } from '../app';

/** Stands in for the browser's Notification API. */
class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static shown: FakeNotification[] = [];
  static requestPermission = vi.fn(async () => {
    FakeNotification.permission = 'granted';
    return FakeNotification.permission;
  });
  onclick: (() => void) | null = null;
  closed = false;
  constructor(
    readonly title: string,
    readonly options: NotificationOptions,
  ) {
    FakeNotification.shown.push(this);
  }
  close() {
    this.closed = true;
  }
}

function change(id: string, reviewRequest: string | null): ActiveChangeListItem {
  return {
    id,
    name: id,
    archived: false,
    archivedOn: null,
    path: `openspec/changes/${id}`,
    lastModified: '2026-12-01T00:00:00.000Z',
    schema: { name: 'spec-driven', from: 'default', source: 'builtin' },
    artifacts: [
      { id: 'proposal', generates: 'proposal.md', status: 'done', requires: [], missing: [] },
    ],
    state: 'planning',
    progress: { completed: 0, total: 0, inProgress: 0 },
    sections: [],
    currentTask: null,
    warnings: [],
    currentSection: null,
    review: reviewRequest ? 'pending' : 'none',
    reviewRequest,
    groups: [],
    impact: { specs: 0, added: 0, modified: 0, removed: 0, renamed: 0 },
  };
}

function project(changes: ActiveChangeListItem[]): ProjectResponse {
  return {
    name: 'sample',
    store: null,
    steering: true,
    summary: {
      activeByState: { planning: changes.length, ready: 0, 'in-progress': 0, complete: 0 },
      tasks: { completed: 0, total: 0 },
      specs: 0,
      requirements: 0,
      archived: 0,
    },
    changes,
    warnings: [],
  };
}

let source: EventSourceLike;
let response: ProjectResponse;
let fetches: number;

async function renderApp() {
  source = { onopen: null, onmessage: null, onerror: null, close() {} };
  fetches = 0;
  render(
    <App
      live={{
        connect: () => source,
        fetchJson: async (path) => {
          if (path === '/api/project') fetches++;
          if (path === '/api/groups') return { exists: false, groups: [], warnings: [] };
          // The agent line and request lists; not counted here.
          if (path === '/api/agent') return { connected: true, connectedAt: null, waiting: false };
          if (path.startsWith('/api/requests')) return { requests: [] };
          if (path === '/api/specs') return { specs: [] };
          if (path === '/api/setup') return { setup: false, folder: '/p', cli: true };
          if (path === '/api/project') return response;
          // Other pages (the review view a notification opens) stay loading: answering them
          // with the project list would make them fail after the test ends.
          return new Promise(() => {});
        },
      }}
    />,
  );
  await waitFor(() => expect(fetches).toBe(1));
  // The first list has loaded (the shell shows the project name) before any event arrives.
  await screen.findByText('sample');
  await act(async () => {});
}

/** What the server sends when a review file changes, then the answer to the refetch. */
async function reviewEvent(id: string, next: ProjectResponse) {
  response = next;
  const before = fetches;
  const event: ChangedEvent = { type: 'changed', scopes: [`reviews:${id}`] };
  act(() => source.onmessage?.(new MessageEvent('message', { data: JSON.stringify(event) })));
  await waitFor(() => expect(fetches).toBe(before + 1));
  // The home page has rendered the new list: one review badge per change with a request.
  const tags = next.changes.map((item) => `${item.id}:${item.reviewRequest ?? '-'}`).join(',');
  await waitFor(() => {
    const shown = [...document.querySelectorAll('[data-change]')].map(
      (row) =>
        `${row.getAttribute('data-change')}:${row.querySelector('[data-review]') ? 'x' : '-'}`,
    );
    expect(shown.join(',')).toBe(tags.replace(/:[^-,][^,]*/g, ':x'));
  });
  // That render happened outside act(), so Preact runs its effects after the next frame.
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
}

beforeEach(() => {
  FakeNotification.permission = 'granted';
  FakeNotification.shown = [];
  FakeNotification.requestPermission.mockClear();
  vi.stubGlobal('Notification', FakeNotification);
  window.location.hash = '';
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('spec scenario: a new agent request announced by a reviews event shows a notification when permitted', async () => {
  response = project([change('add-login', null), change('add-search', null)]);
  await renderApp();
  await reviewEvent('add-login', project([change('add-login', 'r1'), change('add-search', null)]));

  expect(FakeNotification.shown).toHaveLength(1);
  const [notification] = FakeNotification.shown;
  expect(notification!.title).toBe('Review requested');
  expect(notification!.options).toEqual({
    body: 'add-login is waiting for your review.',
    tag: 'stargaze-review-r1',
  });
  // Clicking it opens the review view.
  act(() => notification!.onclick!());
  expect(window.location.hash).toBe('#/changes/add-login/docs/proposal.md');
  expect(notification!.closed).toBe(true);
});

test('no notification without permission, and the request is not announced later either', async () => {
  for (const permission of ['default', 'denied'] as const) {
    FakeNotification.permission = permission;
    response = project([change('add-login', null)]);
    await renderApp();
    await reviewEvent('add-login', project([change('add-login', 'r1')]));
    expect([permission, FakeNotification.shown]).toEqual([permission, []]);
    FakeNotification.permission = 'granted';
    await reviewEvent('add-login', project([change('add-login', 'r1')]));
    expect(FakeNotification.shown).toEqual([]);
    cleanup();
  }
});

test('requests open when the page loads, repeated ones and the user own comments are not announced', async () => {
  response = project([change('add-login', 'r0'), change('add-search', null)]);
  await renderApp();
  await reviewEvent('add-login', project([change('add-login', 'r0'), change('add-search', null)]));
  // A comment from the page opens a pending round requested by the user: no reviewRequest.
  await reviewEvent('add-search', project([change('add-login', 'r0'), change('add-search', null)]));
  expect(FakeNotification.shown).toEqual([]);
  // A new request on a change that already had one is announced once.
  await reviewEvent('add-login', project([change('add-login', 'r2'), change('add-search', null)]));
  await reviewEvent('add-login', project([change('add-login', 'r2'), change('add-search', null)]));
  expect(FakeNotification.shown.map((shown) => shown.options.tag)).toEqual(['stargaze-review-r2']);
});

test('permission is asked only from the button, which disappears once answered', async () => {
  FakeNotification.permission = 'default';
  response = project([]);
  await renderApp();
  expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Enable notifications' }));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Enable notifications' })).toBeNull(),
  );
  expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
});

test('no button when permission was already decided or the browser has no notifications', async () => {
  response = project([]);
  await renderApp();
  expect(screen.queryByRole('button', { name: 'Enable notifications' })).toBeNull();
  cleanup();
  vi.stubGlobal('Notification', undefined);
  await renderApp();
  expect(screen.queryByRole('button', { name: 'Enable notifications' })).toBeNull();
});
