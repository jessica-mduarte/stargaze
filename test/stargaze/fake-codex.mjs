// A stand-in for `codex app-server`, speaking the shapes recorded in add-agent-choice's
// design (Findings): JSONL with no `jsonrpc` field. Every line it receives is appended to
// the file in FAKE_AGENT_LOG. FAKE_AGENT_NOLOGIN=1 makes account/read report no account. A
// turn's text picks what it does:
//   say:<text>   answer with <text>, streamed as two deltas of one agent message
//   tokens       make two model calls and report the thread's token total after each, as
//                `thread/tokenUsage/updated` (shape from the published app-server schema)
//   run:<cmd>    start a command, ask approval, then say the decision it got
//   edit:<path>  start a file change, ask approval, then say the decision it got
//   slow         start a command and wait for turn/interrupt
//   fail         end the turn as failed with an error message
//   crash        print two stderr lines and exit with code 3
// It lists its models in two pages, and refuses to start a thread with "bad-model".
import { appendFileSync } from 'node:fs';

const log = process.env.FAKE_AGENT_LOG;
const threadId = 'thr_fake';
let nextId = 100;
let turn = 0;
const waiting = new Map();

const out = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const notify = (method, params) => out({ method, params });
const turnId = () => `turn_${turn}`;
const say = (text) => {
  const itemId = `msg_${nextId++}`;
  const half = Math.ceil(text.length / 2);
  notify('item/started', {
    threadId,
    turnId: turnId(),
    item: { id: itemId, type: 'agentMessage', text: '' },
  });
  notify('item/agentMessage/delta', {
    threadId,
    turnId: turnId(),
    itemId,
    delta: text.slice(0, half),
  });
  notify('item/agentMessage/delta', {
    threadId,
    turnId: turnId(),
    itemId,
    delta: text.slice(half),
  });
  notify('item/completed', {
    threadId,
    turnId: turnId(),
    item: { id: itemId, type: 'agentMessage', text },
  });
};
const complete = (status = 'completed', error = null) =>
  notify('turn/completed', { threadId, turn: { id: turnId(), status, items: [], error } });
const count = (calls) => ({
  totalTokens: 1100 * calls,
  inputTokens: 1000 * calls,
  cachedInputTokens: 600 * calls,
  cacheWriteInputTokens: 50 * calls,
  outputTokens: 100 * calls,
  reasoningOutputTokens: 20 * calls,
});
let calls = 0;
const reportTokens = (id = threadId) =>
  notify('thread/tokenUsage/updated', {
    threadId: id,
    turnId: turnId(),
    tokenUsage: { total: count(calls), last: count(1), modelContextWindow: 200000 },
  });
const ask = (method, params, callback) => {
  const id = nextId++;
  waiting.set(id, callback);
  out({ id, method, params });
};

function onTurn(text) {
  notify('turn/started', { threadId, turn: { id: turnId(), status: 'inProgress', items: [] } });
  notify('item/started', {
    threadId,
    turnId: turnId(),
    item: { id: 'r1', type: 'reasoning', summary: [] },
  });
  if (text.startsWith('say:')) {
    say(text.slice(4));
    return complete();
  }
  if (text === 'tokens') {
    calls++;
    reportTokens();
    reportTokens(); // Codex repeats the last one when the next model call starts.
    calls++;
    reportTokens();
    reportTokens('thr_other');
    say('ok');
    return complete();
  }
  if (text.startsWith('run:') || text.startsWith('edit:')) {
    const command = text.startsWith('run:');
    const item = command
      ? {
          id: 'c1',
          type: 'commandExecution',
          command: text.slice(4),
          cwd: '.',
          status: 'inProgress',
        }
      : {
          id: 'f1',
          type: 'fileChange',
          changes: [{ path: text.slice(5), kind: 'update', diff: '' }],
          status: 'inProgress',
        };
    notify('item/started', { threadId, turnId: turnId(), item });
    const method = command
      ? 'item/commandExecution/requestApproval'
      : 'item/fileChange/requestApproval';
    return ask(
      method,
      {
        threadId,
        turnId: turnId(),
        itemId: item.id,
        ...(command ? { command: item.command } : {}),
      },
      (result) => {
        const decision = result.decision;
        if (decision === 'cancel') return;
        const declined = decision === 'decline';
        notify('item/completed', {
          threadId,
          turnId: turnId(),
          item: { ...item, status: declined ? 'declined' : 'completed' },
        });
        say(`decision ${decision}`);
        complete();
      },
    );
  }
  if (text === 'slow') {
    notify('item/started', {
      threadId,
      turnId: turnId(),
      item: { id: 'c2', type: 'commandExecution', command: 'npm test', status: 'inProgress' },
    });
    return;
  }
  if (text === 'fail') return complete('failed', { message: 'Model overloaded.' });
  if (text === 'crash') {
    process.stderr.write('codex failure line 1\ncodex failure line 2\n');
    process.exit(3);
  }
  say(`unknown: ${text}`);
  complete();
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    if (log) appendFileSync(log, `${line}\n`);
    const message = JSON.parse(line);
    switch (message.method) {
      case 'initialize':
        out({
          id: message.id,
          result: { userAgent: 'codex_fake/0.9.0', platformFamily: 'unix', platformOs: 'linux' },
        });
        break;
      case 'initialized':
        break;
      case 'account/read':
        out({
          id: message.id,
          result:
            process.env.FAKE_AGENT_NOLOGIN === '1'
              ? { account: null, requiresOpenaiAuth: true }
              : {
                  account: { type: 'chatgpt', email: 'secret@example.com', planType: 'plus' },
                  requiresOpenaiAuth: true,
                },
        });
        break;
      case 'model/list': {
        const second = message.params.cursor === 'page-2';
        const [model, displayName] = second ? ['gpt-small', 'GPT Small'] : ['gpt-big', 'GPT Big'];
        out({
          id: message.id,
          result: {
            data: [{ id: model, model, displayName }],
            nextCursor: second ? null : 'page-2',
          },
        });
        break;
      }
      case 'thread/start':
        if (message.params.model === 'bad-model') {
          out({ id: message.id, error: { code: -32600, message: 'Unknown model bad-model' } });
          break;
        }
        out({ id: message.id, result: { thread: { id: threadId } } });
        notify('thread/started', { thread: { id: threadId } });
        break;
      case 'turn/start':
        turn += 1;
        out({
          id: message.id,
          result: { turn: { id: turnId(), status: 'inProgress', items: [], error: null } },
        });
        onTurn(message.params.input.map((item) => item.text).join(''));
        break;
      case 'turn/interrupt':
        out({ id: message.id, result: {} });
        complete('interrupted');
        break;
      default:
        if (message.id !== undefined && waiting.has(message.id)) {
          const callback = waiting.get(message.id);
          waiting.delete(message.id);
          callback(message.result ?? {}, message.error);
        }
    }
  }
});
process.stdin.on('end', () => process.exit(0));
