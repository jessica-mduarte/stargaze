import { connect } from 'node:net';
import type { Part } from './delegation.js';
import type { AgentRequest } from './requests.js';

/*
 * Delivery into a Claude Code session's inbox (cross-session messaging). The session reads
 * the message as a new turn, like text the user typed, so the agent needs no tool call to
 * receive it.
 *
 * The wire format is not in Claude Code's public docs (it was found in the executable and
 * tested on 2.1.351): newline-terminated JSON lines, an auth line with the session's token
 * first, then the user message. The inbox sends no acknowledgement. Everything that depends
 * on this format is in this module.
 */

/**
 * The onboarding instructions (add-project-onboarding D5): steering first, with constraints
 * only, then the first change built from the features. Sent once, about 110 tokens.
 */
export const ONBOARD_LINE =
  "Set up this project's OpenSpec steering from the answers below. " +
  'In openspec/config.yaml, write `context` with only what an agent cannot infer from the code ' +
  '(the product in one or two sentences, the artifact language if given, and any stack, ' +
  'architecture, patterns, constraints and testing given, as constraints) and add `rules` ' +
  'if the answers imply them; do not put the feature list in the context. ' +
  "Then use openspec-propose for the project's first change: if the answers have a First " +
  'change section, propose that change from it; otherwise use the features as its ' +
  'capabilities and requirements. If stack or architecture are not given, suggest them in ' +
  "that change's design.md with the alternatives considered, for me to approve.";

/** The workflow line a request starts with: what the user would have typed. */
export function workflowLine(request: Pick<AgentRequest, 'kind' | 'change' | 'options'>): string {
  const change = request.change ?? '';
  switch (request.kind) {
    case 'propose':
      return 'Use openspec-propose with the text below.';
    case 'explore':
      return change
        ? `Use openspec-explore on the text below for change ${change}.`
        : 'Use openspec-explore on the text below.';
    case 'revise':
      return `Use openspec-update-change on change ${change} with the text below.`;
    case 'implement':
      return request.options.section
        ? `Use openspec-apply-change on change ${change}; stop after section ${request.options.section}.`
        : `Use openspec-apply-change on change ${change}.`;
    case 'verify':
      return `Use openspec-verify-change on change ${change}.`;
    case 'archive':
      return `Use openspec-archive-change on change ${change}.`;
    case 'other':
      return change
        ? `About change ${change}: do what the text below asks.`
        : 'About this project: do what the text below asks.';
    case 'onboard':
      return ONBOARD_LINE;
  }
}

/** Added when a paused request continues with another plan (add-design-handoff D7). */
export const PLAN_CHANGED_LINE = 'The plan changed since you stopped: read it again first.';

const firstLines = (line: string, planChanged: boolean) =>
  planChanged ? [line, PLAN_CHANGED_LINE] : [line];

/**
 * The message for the dashboard session: the workflow line and the user's text unchanged.
 * No closing line, since it is the user's own turn in the user's own session (design D5).
 */
export function sessionMessage(request: AgentRequest, planChanged = false): string {
  const lines = firstLines(workflowLine(request), planChanged);
  if (request.text.trim()) lines.push('', request.text);
  return lines.join('\n');
}

/**
 * The message for one part of a delegated request (add-task-delegation D6): it names the part's
 * sections and task numbers and nothing else of the plan, which the agent reads itself.
 */
export function partMessage(request: AgentRequest, part: Part, planChanged = false): string {
  const named = [
    ...(part.sections.length > 0
      ? [`${part.sections.length > 1 ? 'sections' : 'section'} ${part.sections.join('; ')}`]
      : []),
    ...(part.tasks.length > 0
      ? [`${part.tasks.length > 1 ? 'tasks' : 'task'} ${part.tasks.join(', ')}`]
      : []),
  ].join(' and ');
  const line = `Use openspec-apply-change on change ${request.change}; do only ${named}, then stop.`;
  const lines = firstLines(line, planChanged);
  if (request.text.trim()) lines.push('', request.text);
  return lines.join('\n');
}

/** The whole message: the workflow line, the user's text unchanged, and where it came from. */
export function requestMessage(request: AgentRequest, planChanged = false): string {
  const lines = firstLines(workflowLine(request), planChanged);
  if (request.text.trim()) lines.push('', request.text);
  lines.push('', `(sent by the user from Stargaze, request ${request.id})`);
  return lines.join('\n');
}

/** The lines written to the inbox for one message. */
export function inboxLines(token: string, content: string): string {
  return (
    `${JSON.stringify({ type: 'auth', token })}\n` +
    `${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`
  );
}

/**
 * Sends one message into the inbox. Resolves true once it is written, false when the inbox
 * cannot be reached or the write fails (the caller then keeps the request queued).
 */
export function deliver(
  inbox: { address: string; token: string },
  content: string,
  timeoutMs = 3000,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const socket = connect(inbox.address);
    const done = (result: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!result) socket.destroy();
      resolve(result);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    socket.once('error', () => done(false));
    socket.once('connect', () => {
      socket.end(inboxLines(inbox.token, content), () => done(true));
    });
  });
}
