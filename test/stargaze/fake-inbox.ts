import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * A stand-in for a Claude Code session's inbox: a named pipe on Windows, a Unix socket
 * elsewhere. It records every connection's received text.
 */
export interface FakeInbox {
  address: string;
  /** The text of each connection that sent something, in order. */
  received: string[];
  /** How many connections were opened, including ones that sent nothing. */
  connections: number;
  /** Resolves once `count` connections have sent something and closed. */
  waitFor(count: number): Promise<string[]>;
  close(): Promise<void>;
}

export async function startFakeInbox(): Promise<FakeInbox> {
  const id = `stargaze-test-${randomBytes(6).toString('hex')}`;
  const address =
    process.platform === 'win32' ? `\\\\.\\pipe\\${id}` : join(tmpdir(), `${id}.sock`);
  const inbox: FakeInbox = {
    address,
    received: [],
    connections: 0,
    waitFor: async (count) => {
      while (inbox.received.length < count) await new Promise((r) => setTimeout(r, 10));
      return inbox.received;
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
  // Texts are kept in the order the connections were opened, which is the order of delivery;
  // a text counts once its connection has closed.
  const texts: string[] = [];
  const closed = new Set<number>();
  const server: Server = createServer((socket) => {
    const index = inbox.connections++;
    texts[index] = '';
    socket.on('data', (chunk) => (texts[index] += chunk.toString('utf8')));
    socket.on('error', () => {});
    socket.on('close', () => {
      closed.add(index);
      inbox.received = texts.filter((text, at) => text && closed.has(at));
    });
  });
  await new Promise<void>((resolve) => server.listen(address, resolve));
  return inbox;
}

/** The user-message contents in a connection's received text. */
export function messagesOf(text: string): { token: string | null; contents: string[] } {
  const lines = text
    .split('\n')
    .filter(Boolean)
    .map(
      (line) => JSON.parse(line) as { type: string; token?: string; message?: { content: string } },
    );
  return {
    token: lines[0]?.type === 'auth' ? (lines[0].token ?? null) : null,
    contents: lines.filter((line) => line.type === 'user').map((line) => line.message!.content),
  };
}
