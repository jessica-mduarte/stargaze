import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { findOpenSpecRoot } from '../core/root.js';
import { readConnection, removeConnection, writeConnection } from '../stargaze/connection.js';
import { deliverQueued, removeSessionMarker, writeSessionMarker } from '../stargaze/dispatch.js';
import { deliver } from '../stargaze/inbox.js';

/*
 * `stargaze connect` and `stargaze disconnect`: which Claude Code session receives the
 * dashboard's requests. `connect` runs inside the session (typed as `! npx openspec-stargaze
 * connect`, which costs no tokens), reads the session's inbox from the environment Claude
 * Code gives its shell commands, records it in the home folder and sends one test message.
 * Output is a single line.
 */

export const CONNECT_USAGE = `Usage: stargaze connect
       stargaze disconnect

connect     Run inside a Claude Code session (type: ! npx openspec-stargaze connect).
            Requests sent from the dashboard then arrive in that session as messages.
            A new connect replaces the previous session for this project.
disconnect  Stop sending requests to the connected session; they stay queued.
`;

export const SOCKET_VARIABLE = 'CLAUDE_CODE_MESSAGING_SOCKET';
export const TOKEN_VARIABLE = 'CLAUDE_CODE_MESSAGING_TOKEN';

/** The test message `connect` sends; short, and asks for no reply. */
export function testMessage(project: string): string {
  return `Stargaze connected: requests from the ${project} dashboard will arrive in this session. No reply needed.`;
}

export interface ConnectDeps {
  cwd: string;
  env: Record<string, string | undefined>;
  out: (text: string) => void;
  err: (text: string) => void;
  /** Home folder override (tests). */
  home?: string;
}

export async function connectCommand(
  action: 'connect' | 'disconnect',
  argv: string[],
  deps: ConnectDeps,
): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options: { help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    deps.err(`${(error as Error).message}\n\n${CONNECT_USAGE}`);
    return 1;
  }
  if (parsed.values.help) {
    deps.out(CONNECT_USAGE);
    return 0;
  }
  const root = findOpenSpecRoot(deps.cwd);
  if (!root) {
    deps.err(
      'stargaze: no OpenSpec project found here (no openspec/ folder at or above this folder).\n',
    );
    return 1;
  }

  if (action === 'disconnect') {
    const had = removeConnection(root, deps.home);
    removeSessionMarker(root);
    deps.out(had ? 'Disconnected: new requests stay queued.\n' : 'No session was connected.\n');
    return 0;
  }

  const address = deps.env[SOCKET_VARIABLE];
  const token = deps.env[TOKEN_VARIABLE];
  if (!address || !token) {
    deps.err(
      `stargaze: this session cannot receive messages (${SOCKET_VARIABLE} is not set; it needs Claude Code 2.1.234 or later on Windows, 2.1.224 elsewhere). Use "stargaze request wait" instead.\n`,
    );
    return 1;
  }
  const previous = readConnection(root, deps.home);
  writeConnection(root, { address, token }, deps.home);
  if (!(await deliver({ address, token }, testMessage(basename(root))))) {
    // Leave things as they were: a connection that cannot deliver is worse than none.
    if (previous) writeConnection(root, previous, deps.home, new Date(previous.connectedAt));
    else removeConnection(root, deps.home);
    deps.err(
      'stargaze: could not reach this session\'s inbox; nothing changed. Use "stargaze request wait" instead.\n',
    );
    return 1;
  }
  writeSessionMarker(root);
  const sent = await deliverQueued(root, deps.home);
  const queued = sent.length > 0 ? ` ${sent.length} queued request(s) sent now.` : '';
  deps.out(
    `Connected: dashboard requests for ${basename(root)} will arrive in this session.${queued}\n`,
  );
  return 0;
}
