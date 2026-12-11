// Fails when Stargaze grows past size-budget.json. Run after `npm run build` with `npm run size`.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { checkDependencies, checkWebJavaScript, formatKb, type SizeBudget } from './size-rules.ts';

const ROOT = join(import.meta.dirname, '..');
const WEB_DIST = join(ROOT, 'dist', 'web');

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

function gzipTotal(files: string[]): number {
  return files.reduce((sum, file) => sum + gzipSync(readFileSync(file), { level: 9 }).length, 0);
}

const budget = readJson<SizeBudget>(join(ROOT, 'size-budget.json'));
const pkg = readJson<{ dependencies?: Record<string, string> }>(join(ROOT, 'package.json'));
const installed = Object.keys(pkg.dependencies ?? {});

const problems = checkDependencies(installed, budget.runtimeDependencies);

if (!existsSync(WEB_DIST)) {
  problems.push('dist/web does not exist: run `npm run build` first');
} else {
  const files = listFiles(WEB_DIST);
  const js = gzipTotal(files.filter((file) => file.endsWith('.js')));
  const css = gzipTotal(files.filter((file) => file.endsWith('.css')));
  console.log(
    `Runtime dependencies: ${installed.length ? installed.join(', ') : 'none'}\n` +
      `Web JavaScript: ${formatKb(js)} gzip (budget ${formatKb(budget.webJavaScriptGzipBytes)})\n` +
      `Web CSS: ${formatKb(css)} gzip`,
  );
  problems.push(...checkWebJavaScript(js, budget.webJavaScriptGzipBytes));
}

if (problems.length > 0) {
  console.error(`\nSize budget failed:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exitCode = 1;
}
