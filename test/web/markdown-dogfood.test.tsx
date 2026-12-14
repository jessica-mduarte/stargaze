// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/preact';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { Markdown, parseMarkdown } from '../../web/src/markdown/markdown.js';

/*
 * Renders every planning document of this repository (and of the fixtures), as real
 * examples of what the viewer meets: all blocks are known token types and every line
 * range stays inside the file.
 */

const repo = join(import.meta.dirname, '..', '..');

function markdownFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(path);
    return entry.name.endsWith('.md') ? [path] : [];
  });
}

const files = [
  ...markdownFiles(join(repo, 'openspec')),
  ...markdownFiles(join(repo, 'test', 'fixtures')),
];
const KNOWN = new Set([
  'heading',
  'paragraph',
  'list',
  'code',
  'table',
  'blockquote',
  'hr',
  'html',
]);

afterEach(cleanup);

test('there are documents to check', () => {
  expect(files.length).toBeGreaterThan(20);
});

test.each(files.map((file) => [relative(repo, file).replaceAll('\\', '/'), file]))(
  'renders %s',
  (_name, file) => {
    const source = readFileSync(file, 'utf8');
    const sourceLines = source.replace(/\r\n?/g, '\n').split('\n');
    const lineCount = source.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').length;
    const parsed = parseMarkdown(source);
    for (const block of parsed.blocks) {
      expect(KNOWN, `unexpected ${block.token.type} at line ${block.start}`).toContain(
        block.token.type,
      );
      expect(block.start).toBeGreaterThanOrEqual(1);
      expect(block.end).toBeGreaterThanOrEqual(block.start);
      expect(block.end).toBeLessThanOrEqual(lineCount);
      if (block.token.type === 'heading') {
        expect(sourceLines[block.start - 1]).toMatch(/^ {0,3}#/);
      }
    }
    const { container } = render(<Markdown source={source} parsed={parsed} />);
    expect(container.querySelectorAll('[data-lines]').length).toBe(parsed.blocks.length);
    expect(container.querySelector('script, img, iframe')).toBeNull();
  },
);
