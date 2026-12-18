// Fails when a color is hard-coded outside web/src/theme/. Run with `npm run lint:colors`.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { findColorViolations, isThemeFile } from './color-rules.ts';

const ROOT = join(import.meta.dirname, '..');
const CHECKED = /\.(?:ts|tsx|css|html)$/;

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(path);
    return CHECKED.test(entry.name) ? [path] : [];
  });
}

let count = 0;
for (const file of listFiles(join(ROOT, 'web'))) {
  const path = relative(ROOT, file).replaceAll('\\', '/');
  if (isThemeFile(path)) continue;
  for (const { line, match, reason } of findColorViolations(readFileSync(file, 'utf8'), path)) {
    console.error(`${path}:${line}  ${match}  (${reason}; use a theme color instead)`);
    count++;
  }
}

if (count > 0) {
  console.error(`\n${count} hard-coded color(s) found. Colors belong in web/src/theme/.`);
  process.exitCode = 1;
} else {
  console.log('No hard-coded colors outside web/src/theme/.');
}
