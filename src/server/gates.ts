import type { GateId } from '../core/gates.js';
import type { ChangeModel } from '../core/project.js';
import { readGateSettings, recordSkip, type GateSettings } from '../stargaze/gates.js';
import { changeDir, changeStatus } from './reviews.js';
import { HttpError } from './router.js';

/*
 * Server-side gates: a gated action (an implement request, an archive) passes when its gate
 * is disabled for the project or open for the change. Otherwise it needs the page's
 * "Continue anyway", which is recorded before the action runs; without it the server
 * answers 409 with the gate and what it is missing.
 */

const MAX_REASON = 1_000;

export interface Consent {
  reason?: string;
}

/** The `continueAnyway` of a request body, or undefined when the body has none. */
export function parseContinueAnyway(body: unknown): Consent | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const value = (body as Record<string, unknown>).continueAnyway;
  if (value === undefined || value === null || value === false) return undefined;
  if (value === true) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'continueAnyway must be an object');
  }
  const reason = (value as Record<string, unknown>).reason;
  if (reason === undefined || reason === null) return {};
  if (typeof reason !== 'string') throw new HttpError(400, 'continueAnyway.reason must be text');
  if (reason.length > MAX_REASON) {
    throw new HttpError(400, `continueAnyway.reason is longer than ${MAX_REASON} characters`);
  }
  const trimmed = reason.trim();
  return trimmed ? { reason: trimmed } : {};
}

/**
 * Lets the action through, or throws 409. Returns true when it recorded a skip, so the
 * caller can tell the page.
 */
export function passGate(
  root: string,
  change: ChangeModel,
  gate: GateId,
  consent: Consent | undefined,
): boolean {
  if (!readGateSettings(root)[gate]) return false;
  const result = changeStatus(root, change).gates[gate];
  if (result.open) return false;
  if (!consent) {
    throw new HttpError(409, `${gateName(gate)}: ${result.missing.join('; ')}`, {
      gate,
      missing: result.missing,
    });
  }
  recordSkip(changeDir(root, change), {
    gate,
    missing: result.missing,
    ...(consent.reason ? { reason: consent.reason } : {}),
  });
  return true;
}

function gateName(gate: GateId): string {
  return gate === 'implement'
    ? 'Implement waits for an approved plan'
    : 'Archive waits for all tasks done and an approved plan';
}

/** The body of `POST /api/gates`: some of the gates, each true or false. */
export function parseGateSettings(body: unknown): Partial<GateSettings> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be an object');
  }
  const input = body as Record<string, unknown>;
  const settings: Partial<GateSettings> = {};
  for (const gate of ['implement', 'archive'] as const) {
    if (input[gate] === undefined) continue;
    if (typeof input[gate] !== 'boolean') throw new HttpError(400, `${gate} must be true or false`);
    settings[gate] = input[gate];
  }
  if (Object.keys(settings).length === 0) {
    throw new HttpError(400, 'Give "implement" or "archive" as true or false');
  }
  return settings;
}
