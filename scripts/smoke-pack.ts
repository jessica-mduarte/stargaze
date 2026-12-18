// Installs the packed package the way a user would and checks that it works.
// Run after `npm run build` with `npm run smoke`. Needs network access for npm to install
// the runtime dependencies into its npx cache.
//
// 1. `npm pack` into a temporary folder.
// 2. In a fresh folder holding a copy of the `sample` fixture, start
//    `npx file:<tarball> --no-open` and check the health route, the page, its script,
//    the project API and a document; then check that the only files written are the
//    implementation logs of changes with tasks already complete (their catch-up entries).
// 3. In an empty folder, check the dashboard starts in setup mode for that folder, says
//    so, and creates nothing.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { defaultRecordDir, isProcessAlive, readRecord, removeRecord } from '../src/cli/record.ts';

const ROOT = join(import.meta.dirname, '..');
const FIXTURE = join(ROOT, 'test', 'fixtures', 'sample', 'openspec');
const WINDOWS = process.platform === 'win32';
const STARTUP_TIMEOUT_MS = 180_000;

const work = mkdtempSync(join(tmpdir(), 'stargaze-smoke-'));
const problems: string[] = [];
const check = (ok: boolean, message: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
  if (!ok) problems.push(message);
};

/** Runs npm/npx through the shell, which Windows needs for their `.cmd` launchers. */
function quote(arg: string): string {
  return WINDOWS ? `"${arg}"` : `'${arg.replaceAll("'", `'\\''`)}'`;
}
function command(name: string, args: string[]): string {
  return [name, ...args.map(quote)].join(' ');
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort();
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(typeof address === 'object' && address ? address.port : 0));
    });
  });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchOk(url: string): Promise<Response | null> {
  try {
    const response = await fetch(url);
    return response.ok ? response : null;
  } catch {
    return null;
  }
}

/** Stops the dashboard started for `root`: the server process itself, then npx. */
async function stop(root: string, child: ChildProcess): Promise<void> {
  const record = readRecord(root, defaultRecordDir());
  if (record && isProcessAlive(record.pid)) {
    // SIGTERM lets the CLI shut down and remove its record; on Windows it is a hard kill.
    process.kill(record.pid, 'SIGTERM');
    for (let i = 0; i < 50 && isProcessAlive(record.pid); i++) await wait(100);
  }
  removeRecord(root, defaultRecordDir());
  // npx exits once the server has; stop it if it does not within 10 s.
  const exited = new Promise((resolve) => child.once('exit', resolve));
  if (child.exitCode === null && (await Promise.race([exited, wait(10_000)])) === undefined) {
    if (WINDOWS && child.pid !== undefined) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else child.kill('SIGKILL');
  }
  // Leftover processes must not keep this script alive through the pipes.
  child.stdout?.destroy();
  child.stderr?.destroy();
}

try {
  // 1. Pack.
  const pack = spawnSync(command('npm', ['pack', '--json', '--pack-destination', work]), {
    cwd: ROOT,
    shell: true,
    encoding: 'utf8',
  });
  if (pack.status !== 0) throw new Error(`npm pack failed:\n${pack.stderr}`);
  const [packed] = JSON.parse(pack.stdout) as { filename: string; files: { path: string }[] }[];
  const tarball = join(work, packed!.filename);
  const paths = packed!.files.map((file) => file.path);
  check(
    paths.every((path) =>
      /^(dist\/(cli|core|server|stargaze|web)\/|README\.md$|package\.json$)/.test(path),
    ),
    `package holds only the built CLI, web assets, README and package.json (${paths.length} files)`,
  );
  check(paths.includes('dist/web/index.html'), 'package includes dist/web/index.html');
  const spec = `file:${tarball.replaceAll('\\', '/')}`;

  // 2. A fresh folder with an OpenSpec project.
  const project = realpathSync(mkdtempSync(join(work, 'project-')));
  cpSync(FIXTURE, join(project, 'openspec'), { recursive: true });
  const before = listFiles(project);
  const port = await freePort();
  let output = '';
  const child = spawn(command('npx', ['--yes', spec, '--no-open', '--port', String(port)]), {
    cwd: project,
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (data: Buffer) => (output += data.toString()));
  child.stderr.on('data', (data: Buffer) => (output += data.toString()));

  try {
    const base = `http://127.0.0.1:${port}`;
    let health: { ok?: boolean; root?: string } | null = null;
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (!health && Date.now() < deadline && child.exitCode === null) {
      health = (await (await fetchOk(`${base}/api/health`))?.json()) ?? null;
      if (!health) await wait(500);
    }
    check(health?.ok === true, `dashboard answers on port ${port}`);
    if (!health) throw new Error(`the dashboard did not start. Its output:\n${output}`);
    check(
      realpathSync(health.root ?? '').toLowerCase() === project.toLowerCase(),
      'dashboard shows the fresh project',
    );
    check(output.includes(`Dashboard: ${base}/`), 'command prints the dashboard address');

    const page = await (await fetchOk(`${base}/`))?.text();
    const script = page?.match(/src="((?:\.\/|\/)?assets\/[^"]+\.js)"/)?.[1];
    check(script !== undefined, 'page links its script');
    check(
      script !== undefined && (await fetchOk(new URL(script, `${base}/`).href)) !== null,
      'page script loads',
    );

    const projectData = (await (await fetchOk(`${base}/api/project`))?.json()) as {
      changes?: unknown[];
    } | null;
    check((projectData?.changes?.length ?? 0) > 0, 'project API lists the changes');
    const document = await fetchOk(
      `${base}/api/documents?path=${encodeURIComponent('openspec/changes/add-login/tasks.md')}`,
    );
    check(document !== null, 'a document loads');
  } finally {
    await stop(project, child);
  }
  const after = listFiles(project);
  const added = after.filter((path) => !before.includes(path));
  check(
    before.every((path) => after.includes(path)) &&
      added.length > 0 &&
      added.every((path) => /^openspec\/changes\/[^/]+\/\.stargaze\/log\.jsonl$/.test(path)),
    `only catch-up implementation logs were written to the project (${added.join(', ') || 'none'})`,
  );
  for (const path of added) {
    const types = readFileSync(join(project, path), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => (JSON.parse(line) as { type: string }).type);
    check(
      types.length > 0 && types.every((type) => type === 'reconciled'),
      `${path} holds only reconciled entries`,
    );
  }

  // 3. A folder without an OpenSpec project: setup mode.
  const empty = realpathSync(mkdtempSync(join(work, 'empty-')));
  const setupPort = await freePort();
  let setupOutput = '';
  const setupChild = spawn(
    command('npx', ['--yes', spec, '--no-open', '--port', String(setupPort)]),
    { cwd: empty, shell: true, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  setupChild.stdout.on('data', (data: Buffer) => (setupOutput += data.toString()));
  setupChild.stderr.on('data', (data: Buffer) => (setupOutput += data.toString()));
  try {
    const base = `http://127.0.0.1:${setupPort}`;
    let setup: { setup?: boolean; folder?: string } | null = null;
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (!setup && Date.now() < deadline && setupChild.exitCode === null) {
      setup = (await (await fetchOk(`${base}/api/setup`))?.json()) ?? null;
      if (!setup) await wait(500);
    }
    check(setup?.setup === true, 'no project: the dashboard starts in setup mode');
    if (!setup) throw new Error(`the setup dashboard did not start. Its output:\n${setupOutput}`);
    check(
      realpathSync(setup.folder ?? '').toLowerCase() === empty.toLowerCase(),
      'no project: setup is offered for that folder',
    );
    check(/is not an OpenSpec project yet/.test(setupOutput), 'no project: says so');
    check(listFiles(empty).length === 0, 'no project: creates nothing');
  } finally {
    await stop(empty, setupChild);
  }
} catch (error) {
  problems.push((error as Error).message);
  console.error(`FAIL ${(error as Error).message}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (problems.length > 0) {
  console.error(`\nPackage smoke test failed (${problems.length}).`);
  process.exitCode = 1;
}
