// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, expect, test, vi } from 'vitest';
import { Markdown, parseMarkdown } from './markdown';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const lines = (element: Element | null) => element?.getAttribute('data-lines');

test('headings get levels, ids and a table of contents entry each', () => {
  const source = '# Design\n\n## Decisions\n\n### D1. `node:http`\n\n## Decisions\n';
  const { headings } = parseMarkdown(source);
  expect(headings).toEqual([
    { id: 'h-design', depth: 1, text: 'Design', line: 1 },
    { id: 'h-decisions', depth: 2, text: 'Decisions', line: 3 },
    { id: 'h-d1-nodehttp', depth: 3, text: 'D1. node:http', line: 5 },
    { id: 'h-decisions-1', depth: 2, text: 'Decisions', line: 7 },
  ]);
  render(<Markdown source={source} />);
  expect(screen.getByRole('heading', { level: 1, name: 'Design' }).id).toBe('h-design');
  const decisions = screen.getAllByRole('heading', { level: 2, name: 'Decisions' });
  expect(decisions.map((heading) => heading.id)).toEqual(['h-decisions', 'h-decisions-1']);
  expect(screen.getByRole('heading', { level: 3 }).querySelector('code')?.textContent).toBe(
    'node:http',
  );
});

test('lists keep their kind, start number and nesting', () => {
  render(<Markdown source={'- one\n- two\n  - nested\n\n3. three\n4. four\n'} />);
  const [outer, nested] = screen.getAllByRole('list');
  expect(outer!.tagName).toBe('UL');
  expect(within(nested!).getByText('nested')).toBeTruthy();
  const ordered = document.querySelector('ol');
  expect(ordered?.getAttribute('start')).toBe('3');
  expect(ordered?.querySelectorAll('li')).toHaveLength(2);
});

test('spec scenario: task checkboxes show their state and cannot be toggled', () => {
  render(<Markdown source={'- [x] 1.1 Done task\n- [ ] 1.2 Open task\n'} />);
  const [done, open] = screen.getAllByRole('checkbox') as HTMLInputElement[];
  expect(done!.checked).toBe(true);
  expect(open!.checked).toBe(false);
  expect(done!.disabled && open!.disabled).toBe(true);
  fireEvent.click(open!);
  expect(open!.checked).toBe(false);
  expect(screen.getByText('1.2 Open task')).toBeTruthy();
  // The checkbox token is rendered once, not also as text.
  expect(document.body.textContent).not.toContain('[ ]');
});

test('tables render header, rows and alignment', () => {
  render(<Markdown source={'| Name | Size |\n|:-----|-----:|\n| yaml | **1.2 MB** |\n'} />);
  const table = screen.getByRole('table');
  const headers = within(table).getAllByRole('columnheader');
  expect(headers.map((cell) => cell.textContent)).toEqual(['Name', 'Size']);
  const cells = within(table).getAllByRole('cell');
  expect(cells[1]!.style.textAlign).toBe('right');
  expect(cells[1]!.querySelector('strong')?.textContent).toBe('1.2 MB');
});

test('code blocks keep their text and language', () => {
  render(<Markdown source={'```ts\nconst a = 1 < 2;\n```\n\nUse `npm test`.'} />);
  const pre = document.querySelector('pre');
  expect(pre?.getAttribute('data-lang')).toBe('ts');
  expect(pre?.textContent).toBe('const a = 1 < 2;');
  expect(screen.getByText('npm test').tagName).toBe('CODE');
});

test('links: external open in a new tab, relative go through the resolver, others are text', () => {
  const resolveLink = vi.fn((href: string) => (href === 'design.md' ? '/docs/design.md' : null));
  render(
    <Markdown
      source={
        '[site](https://example.com) [mail](mailto:a@b.c) [design](design.md) ' +
        '[gone](../../x.md) [bad](javascript:alert(1)) [data](data:text/html,x)'
      }
      resolveLink={resolveLink}
    />,
  );
  const site = screen.getByRole('link', { name: 'site' });
  expect(site.getAttribute('href')).toBe('https://example.com');
  expect(site.getAttribute('target')).toBe('_blank');
  expect(site.getAttribute('rel')).toBe('noopener noreferrer');
  expect(screen.getByRole('link', { name: 'mail' }).getAttribute('href')).toBe('mailto:a@b.c');
  expect(screen.getByRole('link', { name: 'design' }).getAttribute('href')).toContain(
    '/docs/design.md',
  );
  for (const name of ['gone', 'bad', 'data']) {
    expect(screen.queryByRole('link', { name })).toBeNull();
    expect(screen.getByText(name).tagName).toBe('SPAN');
  }
  // Links with a scheme never reach the resolver.
  expect(resolveLink.mock.calls.map(([href]) => href)).toEqual(['design.md', '../../x.md']);
});

test('in-page links scroll to the heading', () => {
  const scroll = vi.fn();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(scroll);
  render(<Markdown source={'See [the decisions](#decisions).\n\n## Decisions\n'} />);
  fireEvent.click(screen.getByRole('link', { name: 'the decisions' }));
  expect(scroll).toHaveBeenCalledTimes(1);
  expect(scroll.mock.contexts[0]).toBe(screen.getByRole('heading', { name: 'Decisions' }));
});

test('each top-level block records its source line range', () => {
  const source =
    '# Title\r\n\r\nFirst paragraph\r\nstill first.\r\n\r\n- a\r\n- b\r\n- c\r\n\r\n```\r\ncode\r\n```\r\n';
  render(<Markdown source={source} />);
  expect(lines(screen.getByRole('heading'))).toBe('1-1');
  expect(lines(screen.getByText(/First paragraph/))).toBe('3-4');
  expect(lines(document.querySelector('ul'))).toBe('6-8');
  expect(lines(document.querySelector('pre'))).toBe('10-12');
});

test('spec scenario: a script in markdown is shown as inert text', () => {
  const source =
    '<script>alert(1)</script>\n\nInline <b onclick="x()">bold</b> and <img src=x onerror=y>.';
  const { container } = render(<Markdown source={source} />);
  expect(container.querySelector('script, b, img')).toBeNull();
  expect(screen.getByText('<script>alert(1)</script>').tagName).toBe('PRE');
  expect(container.textContent).toContain('<b onclick="x()">bold</b>');
  expect(container.textContent).toContain('<img src=x onerror=y>');
});

test('images show their alt text instead of loading', () => {
  const { container } = render(<Markdown source={'![Architecture](https://example.com/a.png)'} />);
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByText('[image: Architecture]').getAttribute('title')).toBe(
    'https://example.com/a.png',
  );
});

test('emphasis, strike-through, quotes, rules and character references', () => {
  const { container } = render(
    <Markdown source={'*em* **strong** ~~old~~ a &amp; b &#x2192; c\n\n> quoted\n\n---\n'} />,
  );
  expect(screen.getByText('em').tagName).toBe('EM');
  expect(screen.getByText('strong').tagName).toBe('STRONG');
  expect(screen.getByText('old').tagName).toBe('DEL');
  expect(container.textContent).toContain('a & b → c');
  expect(screen.getByText('quoted').closest('blockquote')).toBeTruthy();
  expect(container.querySelector('hr')).toBeTruthy();
});
