import { expect, test } from 'vitest';
import {
  checkDependencies,
  checkFontsAndIcons,
  checkWebJavaScript,
  findOutsideRequests,
} from '../scripts/size-rules.ts';

test('approved dependencies pass', () => {
  expect(checkDependencies(['chokidar', 'yaml'], ['yaml', 'chokidar'])).toEqual([]);
});

test('an unapproved dependency fails', () => {
  expect(checkDependencies(['chokidar', 'left-pad'], ['chokidar'])).toEqual([
    'runtime dependency "left-pad" is not approved in size-budget.json',
  ]);
});

test('an approved entry with no dependency fails, so the list stays accurate', () => {
  expect(checkDependencies([], ['open'])).toEqual([
    '"open" is approved in size-budget.json but is not a runtime dependency',
  ]);
});

test('JavaScript within the budget passes and over it fails', () => {
  expect(checkWebJavaScript(40960, 40960)).toEqual([]);
  expect(checkWebJavaScript(40961, 40960)).toEqual([
    'web JavaScript is 40.0 KB gzip, over the 40.0 KB budget',
  ]);
});

test('fonts and icons within the budget pass and over it fail', () => {
  expect(checkFontsAndIcons(36_000, 102_400)).toEqual([]);
  expect(checkFontsAndIcons(110_000, 102_400)[0]).toMatch(/over the 100\.0 KB budget/);
});

test('loading anything from another host is found', () => {
  const css =
    "@font-face{src:url(https://fonts.gstatic.com/a.woff2)}@import 'https://x.dev/a.css';";
  const html =
    '<link rel="stylesheet" href="//cdn.example.com/a.css"><img src="https://x.dev/a.png">';
  const js = "fetch('https://api.example.com/x')";
  expect(findOutsideRequests(css)).toHaveLength(2);
  expect(findOutsideRequests(html)).toHaveLength(2);
  expect(findOutsideRequests(js)).toHaveLength(1);
});

test('local files, namespaces, comments and plain links are not requests', () => {
  const allowed = [
    "src:url(/assets/JetBrainsMono-latin.woff2) format('woff2')",
    'a=`http://www.w3.org/2000/svg`',
    '/*! tailwindcss v4.3.5 | MIT License | https://tailwindcss.com */',
    'Please report this to https://github.com/markedjs/marked.',
    '<a href="https://github.com/Fission-AI/OpenSpec">OpenSpec</a>',
    "fetch('http://127.0.0.1:4747/api/project')",
    '<script src="/theme-init.js"></script>',
  ].join('\n');
  expect(findOutsideRequests(allowed)).toEqual([]);
});
