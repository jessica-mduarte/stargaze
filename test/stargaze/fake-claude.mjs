// A stand-in for `claude` in stream-json mode, speaking the shapes recorded in the
// add-dashboard-session spike (Claude Code 2.1.352). Every line it receives is appended to
// the file in FAKE_CLAUDE_LOG. A user message's text picks what it does:
//   say:<text>   answer with <text>
//   tokens       answer "ok" and report token use in the result
//   edit:<path>  ask to Write <path>; then say "edited" or report the denial
//   ps:<cmd>     ask to run <cmd> in PowerShell, unless a session rule allows it; then say
//                "ran <cmd>" or "refused"
//   psoffered:<cmd>  the same, with the agent itself suggesting the session rule
//   plan         ask to exit plan mode
//   ask          ask an AskUserQuestion; then say the answers it got
//   slow         start a tool and wait for an interrupt
//   garbage      print a line that is not JSON, then answer "ok"
//   crash        print two stderr lines and exit with code 3
//   nologin      report "Not logged in" and exit with code 1
//   hook         send a control request Stargaze does not support, then answer "ok"
// FAKE_CLAUDE_ARGS names a file that gets one line of its arguments per start.
import { appendFileSync, writeFileSync } from 'node:fs';

if (process.env.FAKE_CLAUDE_ARGS)
  appendFileSync(process.env.FAKE_CLAUDE_ARGS, `${JSON.stringify(process.argv.slice(2))}\n`);

if (process.env.FAKE_CLAUDE_PID) writeFileSync(process.env.FAKE_CLAUDE_PID, String(process.pid));

const log = process.env.FAKE_CLAUDE_LOG;
const pendingMcp = Number(process.env.FAKE_CLAUDE_PENDING_MCP ?? '0');
const sessionId = 'fake-session';
let mcpPolls = 0;
let cost = 0;
let initSent = false;
let waiting = null; // { id, onAnswer }
let slow = null;
// Tools a session rule allows. Kept in this process only, so a new session asks again.
const allowed = new Set();

const out = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const text = (value) =>
  out({ type: 'assistant', message: { content: [{ type: 'text', text: value }] } });
const result = (extra = {}) => {
  cost += 0.01;
  out({
    type: 'result',
    subtype: 'success',
    is_error: false,
    session_id: sessionId,
    total_cost_usd: Number(cost.toFixed(2)),
    ...extra,
  });
};

function onUser(content) {
  if (!initSent) {
    initSent = true;
    out({ type: 'system', subtype: 'init', session_id: sessionId, tools: [] });
  }
  if (content.startsWith('say:')) {
    text(content.slice(4));
    result();
  } else if (content === 'tokens') {
    text('ok');
    result({
      usage: {
        input_tokens: 12000,
        output_tokens: 1500,
        cache_read_input_tokens: 40000,
        cache_creation_input_tokens: 300,
        service_tier: 'standard',
      },
    });
  } else if (content.startsWith('edit:')) {
    const file_path = content.slice(5);
    out({
      type: 'assistant',
      message: {
        content: [
          { type: 'tool_use', id: 'toolu_edit', name: 'Write', input: { file_path, content: 'x' } },
        ],
      },
    });
    waiting = {
      id: 'perm-1',
      onAnswer(response) {
        if (response.behavior === 'allow') {
          if (response.updatedPermissions)
            out({ type: 'system', subtype: 'status', permissionMode: 'acceptEdits' });
          out({
            type: 'user',
            message: { content: [{ type: 'tool_result', content: 'File created' }] },
          });
          text('edited');
        } else {
          out({
            type: 'user',
            message: {
              content: [{ type: 'tool_result', is_error: true, content: response.message }],
            },
          });
          text('refused');
        }
        result();
      },
    };
    out({
      type: 'control_request',
      request_id: 'perm-1',
      request: {
        subtype: 'can_use_tool',
        tool_name: 'Write',
        tool_use_id: 'toolu_edit',
        input: { file_path, content: 'x' },
        permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }],
      },
    });
  } else if (content.startsWith('ps:') || content.startsWith('psoffered:')) {
    const command = content.slice(content.indexOf(':') + 1);
    const ran = (ok) => {
      text(ok ? `ran ${command}` : 'refused');
      result();
    };
    if (allowed.has('PowerShell')) return ran(true);
    waiting = {
      id: `ps-${command}`,
      onAnswer(response) {
        for (const update of response.updatedPermissions ?? []) {
          if (update.type !== 'addRules' || update.behavior !== 'allow') continue;
          if (update.destination !== 'session') continue;
          for (const rule of update.rules) if (!rule.ruleContent) allowed.add(rule.toolName);
        }
        ran(response.behavior === 'allow');
      },
    };
    const rule = (ruleContent, destination) => ({
      type: 'addRules',
      rules: [{ toolName: 'PowerShell', ...(ruleContent ? { ruleContent } : {}) }],
      behavior: 'allow',
      destination,
    });
    out({
      type: 'control_request',
      request_id: waiting.id,
      request: {
        subtype: 'can_use_tool',
        tool_name: 'PowerShell',
        input: { command },
        permission_suggestions: content.startsWith('psoffered:')
          ? [rule(undefined, 'session')]
          : [rule(command, 'session'), rule(undefined, 'localSettings')],
      },
    });
  } else if (content === 'plan') {
    waiting = {
      id: 'plan-1',
      onAnswer(response) {
        text(response.behavior);
        result();
      },
    };
    out({
      type: 'control_request',
      request_id: 'plan-1',
      request: { subtype: 'can_use_tool', tool_name: 'ExitPlanMode', input: { plan: 'x' } },
    });
  } else if (content === 'ask') {
    const input = {
      questions: [
        {
          question: 'Which storage?',
          header: 'Storage',
          multiSelect: false,
          options: [{ label: 'SQLite' }, { label: 'JSON files' }],
        },
      ],
    };
    out({
      type: 'assistant',
      message: { content: [{ type: 'tool_use', name: 'AskUserQuestion', input }] },
    });
    waiting = {
      id: 'ask-1',
      onAnswer(response) {
        text(`answers: ${JSON.stringify(response.updatedInput?.answers ?? null)}`);
        result();
      },
    };
    out({
      type: 'control_request',
      request_id: 'ask-1',
      request: {
        subtype: 'can_use_tool',
        tool_name: 'AskUserQuestion',
        input,
        requires_user_interaction: true,
      },
    });
  } else if (content === 'slow') {
    out({
      type: 'assistant',
      message: {
        content: [
          { type: 'tool_use', name: 'PowerShell', input: { command: 'Start-Sleep -Seconds 40' } },
        ],
      },
    });
    slow = setTimeout(() => {
      text('slept');
      result();
    }, 30_000);
  } else if (content === 'garbage') {
    process.stdout.write('this is not json\n');
    text('ok');
    result();
  } else if (content === 'crash') {
    process.stderr.write('boom: something broke\nsecond line\n');
    setTimeout(() => process.exit(3), 20);
  } else if (content === 'nologin') {
    out({
      type: 'result',
      subtype: 'success',
      is_error: true,
      result: 'Not logged in · Please run /login',
      session_id: sessionId,
    });
    setTimeout(() => process.exit(1), 20);
  } else if (content === 'hook') {
    out({ type: 'control_request', request_id: 'hook-1', request: { subtype: 'hook_callback' } });
    text('ok');
    result();
  } else {
    text(`echo: ${content}`);
    result();
  }
}

function onControlRequest(message) {
  const { subtype } = message.request;
  if (subtype === 'initialize') {
    out({
      type: 'control_response',
      response: {
        subtype: 'success',
        request_id: message.request_id,
        response: {
          claude_code_version: '9.9.9-fake',
          current_permission_mode: 'default',
          account: { email: 'secret@example.com' },
          // Shape seen from Claude Code 2.1.355.
          models: [
            { value: 'default', displayName: 'Default (recommended)' },
            { value: 'opus', displayName: 'Opus 5.6' },
            { value: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5', overflow: true },
          ],
        },
      },
    });
  } else if (subtype === 'mcp_status') {
    mcpPolls++;
    const status = mcpPolls <= pendingMcp ? 'pending' : 'connected';
    out({
      type: 'control_response',
      response: {
        subtype: 'success',
        request_id: message.request_id,
        response: { mcpServers: [{ name: 'x', status }] },
      },
    });
  } else if (subtype === 'interrupt') {
    out({
      type: 'control_response',
      response: {
        subtype: 'success',
        request_id: message.request_id,
        response: { still_queued: [] },
      },
    });
    if (slow || waiting) {
      clearTimeout(slow);
      slow = null;
      waiting = null;
      out({
        type: 'user',
        message: {
          content: [
            {
              type: 'tool_result',
              is_error: true,
              content: "The user doesn't want to proceed with this tool use.",
            },
          ],
        },
      });
      out({
        type: 'result',
        subtype: 'error_during_execution',
        is_error: true,
        session_id: sessionId,
        total_cost_usd: cost,
      });
    }
  }
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, index);
    buffer = buffer.slice(index + 1);
    if (!line.trim()) continue;
    if (log) appendFileSync(log, `${line}\n`);
    const message = JSON.parse(line);
    if (message.type === 'user') onUser(message.message.content);
    else if (message.type === 'control_request') onControlRequest(message);
    else if (
      message.type === 'control_response' &&
      waiting &&
      message.response.request_id === waiting.id
    ) {
      const { onAnswer } = waiting;
      waiting = null;
      onAnswer(message.response.response);
    }
  }
});
process.stdin.on('end', () => process.exit(0));
