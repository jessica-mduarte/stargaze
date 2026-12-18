// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, expect, test, vi } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData, type EventSourceLike } from '../api/live';
import type { Change, ChangedEvent, DocumentResponse, ReviewsResponse } from '../api/types';
import { ChangeDocumentPage, SpecDocumentPage } from './document';

const change: Change = {
  id: 'add-login',
  name: 'add-login',
  archived: false,
  archivedOn: null,
  path: 'openspec/changes/add-login',
  lastModified: '2026-12-01T00:00:00.000Z',
  schema: { name: 'spec-driven', from: 'default', source: 'builtin' },
  artifacts: [
    { id: 'proposal', generates: 'proposal.md', status: 'done', requires: [], missing: [] },
    { id: 'specs', generates: 'specs/**/*.md', status: 'done', requires: [], missing: [] },
    { id: 'design', generates: 'design.md', status: 'done', requires: [], missing: [] },
    { id: 'tasks', generates: 'tasks.md', status: 'ready', requires: [], missing: [] },
  ],
  state: 'planning',
  progress: { completed: 0, total: 0, inProgress: 0 },
  tasks: [],
  sections: [],
  currentTask: null,
  deltas: [
    {
      id: 'user-auth',
      path: 'openspec/changes/add-login/specs/user-auth/spec.md',
      added: [],
      modified: [],
      removed: [],
      renamed: [],
    },
  ],
  files: ['design.md', 'notes.md', 'proposal.md', 'specs/user-auth/spec.md'],
  warnings: [],
};

const design = [
  '# Design',
  '',
  'See the [proposal](proposal.md) and the [auth spec](specs/user-auth/spec.md).',
  '',
  '## Context',
  '',
  'Some context.',
  '',
  '## Decisions',
  '',
  '### D1. Use node:http',
  '',
  '#### Detail',
].join('\n');

/** What the reviews endpoint answers; a test may replace it. */
let reviews: ReviewsResponse;
const noReviews = (): ReviewsResponse => {
  const none = (files: string[]) => ({
    state: 'none' as const,
    roundId: null,
    changedFiles: [],
    files,
  });
  return {
    rounds: [],
    change: none(['design.md', 'proposal.md', 'specs/user-auth/spec.md']),
    artifacts: {
      proposal: none(['proposal.md']),
      specs: none(['specs/user-auth/spec.md']),
      design: none(['design.md']),
      tasks: none([]),
    },
    warnings: [],
  };
};

let requested: string[];

/**
 * Renders a page with documents served from `documents` (which a test may change later)
 * and returns `send`, which delivers a server event as the live stream would.
 */
function renderPage(page: preact.JSX.Element, documents: Record<string, string>) {
  requested = [];
  reviews ??= noReviews();
  const source: EventSourceLike = { onopen: null, onmessage: null, onerror: null, close() {} };
  const live = new LiveData({
    connect: () => source,
    fetchJson: async (path) => {
      requested.push(path);
      if (path.endsWith('/reviews')) return reviews;
      if (path.startsWith('/api/changes/') || path.startsWith('/api/history/')) return change;
      const file = new URLSearchParams(path.slice(path.indexOf('?'))).get('path')!;
      if (!(file in documents)) throw new Error('Document not found');
      return {
        path: file,
        content: documents[file]!,
        modified: '2026-12-01T00:00:00.000Z',
      } satisfies DocumentResponse;
    },
  });
  live.start();
  const send = (event: ChangedEvent) =>
    act(() => source.onmessage?.(new MessageEvent('message', { data: JSON.stringify(event) })));
  return { ...render(<LiveContext.Provider value={live}>{page}</LiveContext.Provider>), send };
}

afterEach(() => {
  reviews = noReviews();
  cleanup();
  vi.restoreAllMocks();
});

test('spec scenario: a design document is rendered with its headings', async () => {
  renderPage(<ChangeDocumentPage id="add-login" path="design.md" />, {
    'openspec/changes/add-login/design.md': design,
  });
  expect(await screen.findByRole('heading', { level: 1, name: 'Design' })).toBeTruthy();
  expect(screen.getByText('openspec/changes/add-login/design.md')).toBeTruthy();
  expect(requested).toContain(
    `/api/documents?path=${encodeURIComponent('openspec/changes/add-login/design.md')}`,
  );
  expect(screen.getByRole('link', { name: 'add-login' }).getAttribute('href')).toContain(
    '/changes/add-login',
  );
});

/** The breadcrumb's levels, with where each earlier one links. */
function crumbs() {
  const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
  return [...nav.querySelectorAll('li')].map((item) => {
    const link = item.querySelector('a');
    return [item.textContent?.replace('›', '').trim(), link?.getAttribute('href') ?? null];
  });
}

test('spec scenario: the breadcrumb leads back from a document to its change and the list', async () => {
  renderPage(<ChangeDocumentPage id="add-login" path="design.md" />, {
    'openspec/changes/add-login/design.md': design,
  });
  await screen.findByRole('heading', { level: 1, name: 'Design' });
  expect(crumbs()).toEqual([
    ['Changes', expect.stringMatching(/#?\/$/)],
    ['add-login', expect.stringMatching(/\/changes\/add-login$/)],
    ['design.md', null],
  ]);
  const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(within(nav).getByText('design.md').getAttribute('aria-current')).toBe('page');
});

test('archived documents and main specs have their own breadcrumb', async () => {
  renderPage(<ChangeDocumentPage id="2026-11-02-add-login" path="design.md" archived />, {
    'openspec/changes/archive/2026-11-02-add-login/design.md': design,
  });
  await screen.findByRole('heading', { level: 1, name: 'Design' });
  expect(crumbs()[0]).toEqual(['History', expect.stringMatching(/\/history$/)]);
  cleanup();
  renderPage(<SpecDocumentPage id="identity/sessions" />, {
    'openspec/specs/identity/sessions/spec.md': '# identity/sessions Specification',
  });
  await screen.findByRole('heading', { name: 'identity/sessions Specification' });
  expect(crumbs()).toEqual([
    ['Specs', expect.stringMatching(/\/specs$/)],
    ['identity/sessions', null],
  ]);
});

test("the change's documents are listed in schema order, the open one marked", async () => {
  renderPage(<ChangeDocumentPage id="add-login" path="design.md" />, {
    'openspec/changes/add-login/design.md': design,
  });
  const nav = await screen.findByRole('navigation', { name: 'Documents' });
  const links = within(nav).getAllByRole('link');
  // tasks is not written yet, so it is not listed.
  expect(links.map((link) => link.textContent)).toEqual(['proposal', 'spec: user-auth', 'design']);
  expect(links[1]!.getAttribute('href')).toContain(
    '/changes/add-login/docs/specs/user-auth/spec.md',
  );
  expect(links[2]!.getAttribute('aria-current')).toBe('page');
  expect(links[0]!.getAttribute('aria-current')).toBeNull();
});

test('spec scenario: clicking "Decisions" in the contents scrolls to that heading', async () => {
  const scroll = vi.fn();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(scroll);
  renderPage(<ChangeDocumentPage id="add-login" path="design.md" />, {
    'openspec/changes/add-login/design.md': design,
  });
  const contents = await screen.findByRole('navigation', { name: 'Contents' });
  // Headings down to level 3.
  expect(
    within(contents)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['Design', 'Context', 'Decisions', 'D1. Use node:http']);
  fireEvent.click(within(contents).getByRole('link', { name: 'Decisions' }));
  expect(scroll).toHaveBeenCalledTimes(1);
  expect(scroll.mock.contexts[0]).toBe(
    screen.getByRole('heading', { level: 2, name: 'Decisions' }),
  );
});

test('relative links between documents of the change open in the viewer', async () => {
  renderPage(<ChangeDocumentPage id="add-login" path="specs/user-auth/spec.md" />, {
    'openspec/changes/add-login/specs/user-auth/spec.md':
      'Back to the [design](../../design.md); outside: [readme](../../../../README.md).',
  });
  await screen.findByText(/Back to the/);
  const article = within(document.querySelector('article')!);
  const link = article.getByRole('link', { name: 'design' });
  expect(link.getAttribute('href')).toContain('/changes/add-login/docs/design.md');
  // Climbs out of the change folder: shown as text only.
  expect(article.queryByRole('link', { name: 'readme' })).toBeNull();
});

test('an archived change reads its documents from the archive folder', async () => {
  renderPage(<ChangeDocumentPage id="2026-11-02-add-login" path="design.md" archived />, {
    'openspec/changes/archive/2026-11-02-add-login/design.md': design,
  });
  expect(await screen.findByRole('heading', { level: 1, name: 'Design' })).toBeTruthy();
  expect(requested).toContain('/api/history/2026-11-02-add-login');
});

test('a main spec is rendered by capability id, links to other specs stay in the viewer', async () => {
  renderPage(<SpecDocumentPage id="identity/sessions" />, {
    'openspec/specs/identity/sessions/spec.md':
      '# identity/sessions Specification\n\nRelated: [user-auth](../../user-auth/spec.md).',
  });
  expect(
    await screen.findByRole('heading', { name: 'identity/sessions Specification' }),
  ).toBeTruthy();
  expect(screen.getByRole('link', { name: 'user-auth' }).getAttribute('href')).toContain(
    '/specs/user-auth',
  );
  expect(screen.getByRole('link', { name: 'Specs' }).getAttribute('href')).toContain('/specs');
  expect(screen.queryByRole('navigation', { name: 'Documents' })).toBeNull();
});

test('YAML files are shown as text', async () => {
  renderPage(<ChangeDocumentPage id="add-login" path=".openspec.yaml" />, {
    'openspec/changes/add-login/.openspec.yaml': 'schema: spec-driven\n# not a heading\n',
  });
  const pre = await screen.findByText(/schema: spec-driven/);
  expect(pre.tagName).toBe('PRE');
  expect(screen.queryByRole('heading', { name: /not a heading/ })).toBeNull();
});

test('a missing document shows the error', async () => {
  renderPage(<ChangeDocumentPage id="add-login" path="nope.md" />, {});
  expect(await screen.findByText('Could not load this document: Document not found')).toBeTruthy();
});

test('delta specs and main specs are highlighted, other documents are not', async () => {
  const delta = '# Delta\n\n## ADDED Requirements\n\n### Requirement: Login\n\n#### Scenario: Ok\n';
  renderPage(<ChangeDocumentPage id="add-login" path="specs/user-auth/spec.md" />, {
    'openspec/changes/add-login/specs/user-auth/spec.md': delta,
  });
  expect(await screen.findByRole('region', { name: 'Added requirements' })).toBeTruthy();
  cleanup();

  renderPage(<SpecDocumentPage id="user-auth" />, {
    'openspec/specs/user-auth/spec.md':
      '# user-auth\n\n## Requirements\n\n### Requirement: Login\n',
  });
  expect(await screen.findByRole('region', { name: 'Requirement: Login' })).toBeTruthy();
  cleanup();

  renderPage(<ChangeDocumentPage id="add-login" path="design.md" />, {
    'openspec/changes/add-login/design.md': delta,
  });
  await screen.findByRole('heading', { name: 'Requirement: Login' });
  expect(screen.queryByRole('region', { name: 'Added requirements' })).toBeNull();
});

const proposal = [
  '# Proposal',
  '',
  '## Why',
  '',
  'Because.',
  '',
  '## What Changes',
  '',
  'Things.',
  '',
  '## Impact',
  '',
  'Some.',
].join('\n');
const proposalPath = 'openspec/changes/add-login/proposal.md';

/**
 * Lays headings out as a browser would: 300px apart, scrolled by `scrollY`, and pushed
 * down 200px when the document contains the "Inserted" paragraph.
 */
function fakeLayout() {
  const layout = { scrollY: 350 };
  const order = ['h-proposal', 'h-why', 'h-what-changes', 'h-impact'];
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const index = order.indexOf(this.id);
    const shift = document.body.textContent?.includes('Inserted') ? 200 : 0;
    const top = index < 0 ? 0 : index * 300 + (index > 0 ? shift : 0) - layout.scrollY;
    return {
      top,
      bottom: top + 30,
      left: 0,
      right: 0,
      width: 0,
      height: 30,
      x: 0,
      y: top,
      toJSON() {},
    };
  });
  const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(((_x: number, y: number) => {
    layout.scrollY += y;
  }) as typeof window.scrollBy);
  return { layout, scrollBy };
}

test('spec scenario: the open document refreshes when the agent rewrites it', async () => {
  const documents = { [proposalPath]: proposal };
  const { send } = renderPage(<ChangeDocumentPage id="add-login" path="proposal.md" />, documents);
  await screen.findByRole('heading', { name: 'Why' });

  documents[proposalPath] = proposal.replace('Because.', 'Because the agent said so.');
  send({ type: 'changed', scopes: ['change:add-login'] });
  expect(await screen.findByText('Because the agent said so.')).toBeTruthy();
  expect(screen.queryByText('Because.')).toBeNull();
});

test('a refresh keeps the heading being read at the same place on screen', async () => {
  const { layout, scrollBy } = fakeLayout();
  const documents = { [proposalPath]: proposal };
  const { send } = renderPage(<ChangeDocumentPage id="add-login" path="proposal.md" />, documents);
  await screen.findByRole('heading', { name: 'Why' });
  // Scrolled 350px: "Why" (at 300) is the last heading above the top, 50px above it.

  documents[proposalPath] = proposal.replace('# Proposal', '# Proposal\n\nInserted');
  send({ type: 'changed', scopes: ['change:add-login'] });
  await screen.findByText('Inserted');
  await waitFor(() => expect(scrollBy).toHaveBeenCalledTimes(1));
  expect(scrollBy).toHaveBeenCalledWith(0, 200);
  expect(screen.getByRole('heading', { name: 'Why' }).getBoundingClientRect().top).toBe(-50);
  expect(layout.scrollY).toBe(550);
});

test('when the heading being read is gone, the scroll position is left alone', async () => {
  const { scrollBy } = fakeLayout();
  const documents = { [proposalPath]: proposal };
  const { send } = renderPage(<ChangeDocumentPage id="add-login" path="proposal.md" />, documents);
  await screen.findByRole('heading', { name: 'Why' });

  documents[proposalPath] = proposal.replace('## Why', '## Motivation') + '\n\nInserted';
  send({ type: 'changed', scopes: ['change:add-login'] });
  await screen.findByRole('heading', { name: 'Motivation' });
  expect(scrollBy).not.toHaveBeenCalled();
});

test('events for other changes do not re-fetch the document', async () => {
  const documents = { [proposalPath]: proposal };
  const { send } = renderPage(<ChangeDocumentPage id="add-login" path="proposal.md" />, documents);
  await screen.findByRole('heading', { name: 'Why' });
  const before = requested.length;
  send({ type: 'changed', scopes: ['change:add-export', 'specs'] });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(requested.length).toBe(before);
});

test('the raw toggle shows the markdown as written and switches back', async () => {
  renderPage(<ChangeDocumentPage id="add-login" path="proposal.md" />, {
    [proposalPath]: proposal,
  });
  const toggle = await screen.findByRole('button', { name: 'Raw markdown' });
  expect(toggle.getAttribute('aria-pressed')).toBe('false');

  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByLabelText('Raw markdown').textContent).toBe(proposal);
  expect(screen.queryByRole('heading', { name: 'Why' })).toBeNull();
  expect(screen.queryByRole('navigation', { name: 'Contents' })).toBeNull();

  fireEvent.click(toggle);
  expect(screen.getByRole('heading', { name: 'Why' })).toBeTruthy();
  expect(screen.getByRole('navigation', { name: 'Contents' })).toBeTruthy();
});

test('spec scenario: "copy path" puts the path relative to the project on the clipboard', async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  renderPage(<ChangeDocumentPage id="add-login" path="tasks.md" />, {
    'openspec/changes/add-login/tasks.md': '- [ ] 1.1 Task',
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Copy path' }));
  expect(writeText).toHaveBeenCalledWith('openspec/changes/add-login/tasks.md');
  expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
});

test('a failed copy says so', async () => {
  const writeText = vi.fn(async () => {
    throw new Error('denied');
  });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  renderPage(<SpecDocumentPage id="user-auth" />, {
    'openspec/specs/user-auth/spec.md': '# user-auth',
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Copy path' }));
  expect(await screen.findByRole('button', { name: 'Could not copy' })).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith('openspec/specs/user-auth/spec.md');
});

test('other files of the change are listed in their own group and open in the viewer', async () => {
  renderPage(<ChangeDocumentPage id="add-login" path="notes.md" />, {
    'openspec/changes/add-login/notes.md': '# Notes',
  });
  const other = await screen.findByRole('navigation', { name: 'Other files' });
  const link = within(other).getByRole('link', { name: 'notes.md' });
  expect(link.getAttribute('aria-current')).toBe('page');
  expect(link.getAttribute('href')).toContain('/changes/add-login/docs/notes.md');
  expect(
    within(screen.getByRole('navigation', { name: 'Documents' }))
      .getAllByRole('link')
      .map((item) => item.textContent),
  ).toEqual(['proposal', 'spec: user-auth', 'design']);
  expect(await screen.findByRole('heading', { name: 'Notes' })).toBeTruthy();
});
