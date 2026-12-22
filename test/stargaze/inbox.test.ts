import { expect, test } from 'vitest';
import {
  deliver,
  ONBOARD_LINE,
  partMessage,
  requestMessage,
  sessionMessage,
  workflowLine,
} from '../../src/stargaze/inbox.js';
import type { AgentRequest } from '../../src/stargaze/requests.js';
import { messagesOf, startFakeInbox } from './fake-inbox.js';

const request = (fields: Partial<AgentRequest>): AgentRequest => ({
  id: 5,
  kind: 'revise',
  change: 'add-login',
  text: '',
  options: {},
  state: 'queued',
  order: 5,
  scope: ['change:add-login'],
  createdAt: '2026-12-17T10:00:00.000Z',
  ...fields,
});

test('each kind names its OpenSpec workflow', () => {
  const line = (fields: Partial<AgentRequest>) => workflowLine(request(fields));
  expect(line({ kind: 'propose', change: null })).toBe('Use openspec-propose with the text below.');
  expect(line({ kind: 'explore', change: null })).toBe('Use openspec-explore on the text below.');
  expect(line({ kind: 'explore' })).toBe(
    'Use openspec-explore on the text below for change add-login.',
  );
  expect(line({ kind: 'revise' })).toBe(
    'Use openspec-update-change on change add-login with the text below.',
  );
  expect(line({ kind: 'implement' })).toBe('Use openspec-apply-change on change add-login.');
  expect(line({ kind: 'implement', options: { section: '2. Server' } })).toBe(
    'Use openspec-apply-change on change add-login; stop after section 2. Server.',
  );
  expect(line({ kind: 'verify' })).toBe('Use openspec-verify-change on change add-login.');
  expect(line({ kind: 'archive' })).toBe('Use openspec-archive-change on change add-login.');
  expect(line({ kind: 'other' })).toBe('About change add-login: do what the text below asks.');
  expect(line({ kind: 'other', change: null })).toBe(
    'About this project: do what the text below asks.',
  );
});

test('onboarding: steering with constraints only, then the described first change or one from the features', () => {
  expect(workflowLine(request({ kind: 'onboard', change: null }))).toBe(ONBOARD_LINE);
  expect(ONBOARD_LINE).toBe(
    "Set up this project's OpenSpec steering from the answers below. " +
      'In openspec/config.yaml, write `context` with only what an agent cannot infer from the code ' +
      '(the product in one or two sentences, the artifact language if given, and any stack, ' +
      'architecture, patterns, constraints and testing given, as constraints) and add `rules` ' +
      'if the answers imply them; do not put the feature list in the context. ' +
      "Then use openspec-propose for the project's first change: if the answers have a First " +
      'change section, propose that change from it; otherwise use the features as its ' +
      'capabilities and requirements. If stack or architecture are not given, suggest them in ' +
      "that change's design.md with the alternatives considered, for me to approve.",
  );
  const text = '## Product\nA shop for local bakeries.\n\n## Features\n- Order bread';
  expect(sessionMessage(request({ kind: 'onboard', change: null, text }))).toBe(
    `${ONBOARD_LINE}\n\n${text}`,
  );
});

test('the message is the workflow line, the text unchanged and the request id', () => {
  expect(requestMessage(request({ text: 'Use SQLite instead of JSON files' }))).toBe(
    'Use openspec-update-change on change add-login with the text below.\n\n' +
      'Use SQLite instead of JSON files\n\n' +
      '(sent by the user from Stargaze, request 5)',
  );
  expect(requestMessage(request({ kind: 'verify' }))).toBe(
    'Use openspec-verify-change on change add-login.\n\n(sent by the user from Stargaze, request 5)',
  );
});

test('delivery writes the auth line, then the user message', async () => {
  const inbox = await startFakeInbox();
  try {
    expect(await deliver({ address: inbox.address, token: 'secret' }, 'hello\nworld')).toBe(true);
    const [text] = await inbox.waitFor(1);
    expect(text!.split('\n')).toEqual([
      '{"type":"auth","token":"secret"}',
      '{"type":"user","message":{"role":"user","content":"hello\\nworld"}}',
      '',
    ]);
    expect(messagesOf(text!)).toEqual({ token: 'secret', contents: ['hello\nworld'] });
  } finally {
    await inbox.close();
  }
});

test('an unreachable inbox is reported as not delivered', async () => {
  const inbox = await startFakeInbox();
  await inbox.close();
  expect(await deliver({ address: inbox.address, token: 'secret' }, 'hello')).toBe(false);
});

test('the message for a part names its sections and task numbers, and stops there', () => {
  const part = (sections: string[], tasks: string[], text = '') =>
    partMessage(request({ kind: 'implement', text }), {
      lane: 'lane-2',
      sections,
      tasks,
      within: ['9.9'],
    });
  expect(part(['2. Server'], [])).toBe(
    'Use openspec-apply-change on change add-login; do only section 2. Server, then stop.',
  );
  expect(part([], ['2.1', '2.2'])).toBe(
    'Use openspec-apply-change on change add-login; do only tasks 2.1, 2.2, then stop.',
  );
  expect(part(['1. Setup', '3. Docs'], ['4.1'], 'Use  SQLite\n')).toBe(
    'Use openspec-apply-change on change add-login; ' +
      'do only sections 1. Setup; 3. Docs and task 4.1, then stop.\n\nUse  SQLite\n',
  );
});
