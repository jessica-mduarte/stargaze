import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isMap, isSeq, parseDocument } from 'yaml';
import { CONFIG_FILE_NAMES, OPENSPEC_DIR, findOpenSpecRoot } from '../core/root.js';

/*
 * `stargaze init`: adds one marked approval-gate instruction to the apply guidance in
 * `openspec/config.yaml`, which OpenSpec hands to agents when they implement a change.
 * The only write Stargaze ever makes outside `.stargaze/` folders, and only after the user
 * has seen the exact text and confirmed. Comments, order and line endings are kept.
 */

export const MARKER = '[stargaze]';

/**
 * The instruction. It names the installed `stargaze` command: Stargaze is installed from a
 * release tarball (or linked from a clone), and npx would look the package up on the npm
 * registry, where it is not published.
 */
export function guidanceText(): string {
  return (
    `${MARKER} Before implementing, run "stargaze approval wait <change> --timeout 90s". ` +
    'Exit 0: proceed. Exit 2: still waiting — run it again. ' +
    'Exit 3: revise the plan using the printed comments, then run it again.'
  );
}

export const INIT_USAGE = `Usage: stargaze init [path] [--yes]

Adds a short instruction to openspec/config.yaml (operations.apply.guidance) that
tells agents to wait for your approval in the dashboard before implementing a
change. The text is shown before anything is written. Running it again changes
nothing. Approvals work without it; it only tells agents to use them.

Options:
  -y, --yes   Add the instruction without asking
`;

export interface InitDeps {
  cwd: string;
  out: (text: string) => void;
  err: (text: string) => void;
  /** Asks a yes/no question; null when there is no one to ask (no terminal). */
  confirm: ((question: string) => Promise<boolean>) | null;
}

type Edit =
  { status: 'present' } | { status: 'edit'; text: string } | { status: 'error'; message: string };

/**
 * The config file's text with the instruction added. `text` is null when the project has
 * no config file yet. Refuses files it cannot edit safely.
 */
export function addGuidance(text: string | null, entry: string): Edit {
  const source = text ?? '';
  const document = parseDocument(source);
  if (document.errors.length > 0) {
    return {
      status: 'error',
      message: `it is not valid YAML (${firstLine(document.errors[0]!.message)})`,
    };
  }
  if (document.contents !== null && !isMap(document.contents)) {
    return { status: 'error', message: 'it is not a YAML mapping' };
  }
  for (const [path, label] of [
    [['operations'], 'operations'],
    [['operations', 'apply'], 'operations.apply'],
  ] as const) {
    const node = document.getIn(path, true);
    if (node !== undefined && node !== null && !isMap(node)) {
      return { status: 'error', message: `"${label}" is not a mapping` };
    }
  }
  const guidance = document.getIn(['operations', 'apply', 'guidance'], true);
  if (guidance !== undefined && guidance !== null && !isSeq(guidance)) {
    return { status: 'error', message: '"operations.apply.guidance" is not a list' };
  }
  const before: unknown = document.toJS() ?? {};
  const entries = (before as { operations?: { apply?: { guidance?: unknown[] } } }).operations
    ?.apply?.guidance;
  if (entries?.some((item) => typeof item === 'string' && item.startsWith(MARKER))) {
    return { status: 'present' };
  }

  if (isSeq(guidance)) guidance.add(document.createNode(entry));
  else document.setIn(['operations', 'apply', 'guidance'], document.createNode([entry]));
  let result = document.toString({ lineWidth: 0 });
  if (source.includes('\r\n')) result = result.replace(/\r?\n/g, '\r\n');

  // The result must hold exactly the old data plus the one entry.
  type Config = { operations?: { apply?: { guidance?: unknown[] } } } & Record<string, unknown>;
  const expected = structuredClone(before) as Config;
  const operations = (expected.operations ??= {});
  const apply = (operations.apply ??= {});
  apply.guidance = [...(apply.guidance ?? []), entry];
  const check = parseDocument(result);
  if (check.errors.length > 0 || !isDeepStrictEqual(check.toJS(), expected)) {
    return {
      status: 'error',
      message: 'the edit could not be made without changing other content',
    };
  }
  return { status: 'edit', text: result };
}

export async function initCommand(argv: string[], deps: InitDeps): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { yes: { type: 'boolean', short: 'y' }, help: { type: 'boolean', short: 'h' } },
    });
  } catch (error) {
    deps.err(`${(error as Error).message}\n\n${INIT_USAGE}`);
    return 1;
  }
  if (parsed.values.help) {
    deps.out(INIT_USAGE);
    return 0;
  }
  if (parsed.positionals.length > 1) {
    deps.err(`Expected at most one path.\n\n${INIT_USAGE}`);
    return 1;
  }
  const root = findOpenSpecRoot(join(deps.cwd, parsed.positionals[0] ?? '.'));
  if (!root) {
    deps.err(
      'stargaze: no OpenSpec project found here (no openspec/ folder at or above this folder). Run "openspec init" to set one up.\n',
    );
    return 1;
  }
  const name =
    CONFIG_FILE_NAMES.find((file) => existsSync(join(root, OPENSPEC_DIR, file))) ?? 'config.yaml';
  const file = join(root, OPENSPEC_DIR, name);
  const shown = `${OPENSPEC_DIR}/${name}`;
  const exists = existsSync(file);
  const entry = guidanceText();
  const edit = addGuidance(exists ? readFileSync(file, 'utf8') : null, entry);

  if (edit.status === 'present') {
    deps.out(`The Stargaze instruction is already in ${shown}. Nothing changed.\n`);
    return 0;
  }
  if (edit.status === 'error') {
    deps.err(
      `stargaze: cannot add the instruction to ${shown}: ${edit.message}. Nothing changed.\n`,
    );
    return 1;
  }

  deps.out(
    `${exists ? 'This line will be added to' : 'A new file will be created at'} ${shown}, under operations.apply.guidance:\n\n  - ${entry}\n\n`,
  );
  if (!parsed.values.yes) {
    if (!deps.confirm) {
      deps.err('stargaze: no terminal to confirm in; run "stargaze init --yes" to add it.\n');
      return 1;
    }
    if (!(await deps.confirm('Add it? [y/N] '))) {
      deps.out('Nothing changed.\n');
      return 0;
    }
  }
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temporary, edit.text);
    renameSync(temporary, file);
  } catch (error) {
    rmSync(temporary, { force: true });
    deps.err(`stargaze: could not write ${shown}: ${(error as Error).message}\n`);
    return 1;
  }
  deps.out(`Added to ${shown}. Agents now wait for your approval before implementing.\n`);
  return 0;
}

function firstLine(text: string): string {
  return text.split('\n')[0] ?? text;
}
