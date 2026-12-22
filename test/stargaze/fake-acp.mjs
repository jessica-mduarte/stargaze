// A stand-in for an ACP agent (`cursor-agent acp`, `opencode acp`), speaking the Agent
// Client Protocol version 1 shapes recorded in add-agent-choice's design (Findings). Every
// line it receives is appended to the file in FAKE_AGENT_LOG. FAKE_AGENT_NOLOGIN=1 makes
// `session/new` fail with auth required. A prompt's text picks what it does:
//   say:<text>   answer with <text>, in two chunks of one message
//   tokens       report two model calls as `token_usage` updates (draft RFD), then answer
//   endtokens    report the turn's usage on the prompt response (older unstable shape)
//   context      send only a `usage_update` (context window), then answer
//   edit:<path>  start a tool call, ask permission to edit <path>, then say what was chosen
//   slow         start a tool call and wait for session/cancel
//   fs           call fs/read_text_file on the client, then say the error it got
//   crash        print two stderr lines and exit with code 3
//   refuse       end the turn with stopReason "refusal"
//   garbage      print a line that is not JSON, then answer "ok"
// FAKE_ACP_MODELS=1 makes sessions report a model selector, in groups; =options also offers
// `session/options`, which tells it with no session. The model "bad-model" is refused.
import { appendFileSync } from 'node:fs';

const models = process.env.FAKE_ACP_MODELS;
const configOptions = [
  { id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: 'a', options: [] },
  {
    id: 'the-model',
    name: 'Model',
    category: 'model',
    type: 'select',
    currentValue: 'x/one',
    options: [
      { group: 'x', name: 'X', options: [{ value: 'x/one', name: 'One' }] },
      { group: 'y', name: 'Y', options: [{ value: 'y/two', name: 'Two' }] },
    ],
  },
];

const log = process.env.FAKE_AGENT_LOG;
const sessionId = 'acp-session';
let nextId = 100;
let prompt = null; // the id of the pending session/prompt
const waiting = new Map(); // our request id -> callback

const out = (message) =>
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const update = (value) => out({ method: 'session/update', params: { sessionId, update: value } });
const say = (text, messageId = `m${nextId++}`) => {
  const half = Math.ceil(text.length / 2);
  update({
    sessionUpdate: 'agent_message_chunk',
    messageId,
    content: { type: 'text', text: text.slice(0, half) },
  });
  update({
    sessionUpdate: 'agent_message_chunk',
    messageId,
    content: { type: 'text', text: text.slice(half) },
  });
};
const end = (stopReason = 'end_turn', extra = {}) => {
  out({ id: prompt, result: { stopReason, ...extra } });
  prompt = null;
};
const ask = (method, params, callback) => {
  const id = nextId++;
  waiting.set(id, callback);
  out({ id, method, params });
};

function onPrompt(text) {
  if (text.startsWith('say:')) {
    update({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'thinking' } });
    say(text.slice(4));
    return end();
  }
  if (text === 'tokens') {
    const usage = {
      totalTokens: 1100,
      inputTokens: 1000,
      outputTokens: 100,
      cachedReadTokens: 600,
    };
    update({ sessionUpdate: 'token_usage', usage });
    update({ sessionUpdate: 'token_usage', usage: { ...usage, cachedWriteTokens: 50 } });
    say('ok');
    return end();
  }
  if (text === 'endtokens') {
    say('ok');
    return end('end_turn', {
      usage: { totalTokens: 1100, inputTokens: 400, outputTokens: 100, cachedReadTokens: 600 },
    });
  }
  if (text === 'context') {
    update({ sessionUpdate: 'usage_update', used: 53000, size: 200000 });
    say('ok');
    return end();
  }
  if (text.startsWith('edit:')) {
    const path = text.slice(5);
    const toolCall = {
      toolCallId: 't1',
      title: `Edit ${path}`,
      kind: 'edit',
      status: 'pending',
      rawInput: { path },
    };
    update({ sessionUpdate: 'tool_call', ...toolCall });
    return ask(
      'session/request_permission',
      {
        sessionId,
        toolCall,
        options: [
          { optionId: 'once', name: 'Allow once', kind: 'allow_once' },
          { optionId: 'always', name: 'Always allow', kind: 'allow_always' },
          { optionId: 'no', name: 'Reject', kind: 'reject_once' },
        ],
      },
      (result) => {
        const outcome = result.outcome;
        if (outcome.outcome === 'cancelled') return;
        if (outcome.optionId === 'no') {
          update({ sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'failed' });
          say('denied');
        } else {
          update({ sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'completed' });
          say(`edited with ${outcome.optionId}`);
        }
        end();
      },
    );
  }
  if (text === 'slow') {
    update({
      sessionUpdate: 'tool_call',
      toolCallId: 't2',
      title: 'Run `npm test`',
      kind: 'execute',
      status: 'in_progress',
    });
    return;
  }
  if (text === 'fs') {
    return ask('fs/read_text_file', { sessionId, path: '/x' }, (_result, error) => {
      say(`fs error ${error?.code}`);
      end();
    });
  }
  if (text === 'crash') {
    process.stderr.write('agent failure line 1\nagent failure line 2\n');
    process.exit(3);
  }
  if (text === 'refuse') return end('refusal');
  if (text === 'garbage') {
    process.stdout.write('this is not json\n');
    say('ok');
    return end();
  }
  say(`unknown: ${text}`);
  end();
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
    if (message.method === 'initialize') {
      out({
        id: message.id,
        result: {
          protocolVersion: 1,
          agentCapabilities: models === 'options' ? { sessionCapabilities: { options: {} } } : {},
          agentInfo: { name: 'fake-acp', version: '1.2.3' },
          authMethods: [],
        },
      });
    } else if (message.method === 'session/new') {
      if (process.env.FAKE_AGENT_NOLOGIN === '1') {
        out({ id: message.id, error: { code: -32000, message: 'Authentication required.' } });
      } else out({ id: message.id, result: { sessionId, ...(models ? { configOptions } : {}) } });
    } else if (message.method === 'session/options') {
      out({ id: message.id, result: { configOptions } });
    } else if (message.method === 'session/set_config_option') {
      if (message.params.value === 'bad-model') {
        out({ id: message.id, error: { code: -32602, message: 'Unknown model bad-model' } });
      } else out({ id: message.id, result: { configOptions } });
    } else if (message.method === 'session/prompt') {
      prompt = message.id;
      onPrompt(message.params.prompt.map((block) => block.text).join(''));
    } else if (message.method === 'session/cancel') {
      if (prompt !== null) end('cancelled');
    } else if (message.id !== undefined && waiting.has(message.id)) {
      const callback = waiting.get(message.id);
      waiting.delete(message.id);
      callback(message.result, message.error);
    }
  }
});
process.stdin.on('end', () => process.exit(0));
