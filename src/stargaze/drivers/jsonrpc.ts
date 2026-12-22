import { type DriverIO, isRecord, parseLine } from './driver.js';

/*
 * The JSON-RPC part shared by the ACP and Codex drivers: requests with callbacks, responses
 * to the agent's requests, and notifications. ACP sends the `jsonrpc` field; the Codex
 * app-server omits it (add-agent-choice design, Findings).
 */

export interface RpcError {
  code?: number;
  message: string;
}

export interface RpcHandlers {
  /** A request from the agent; return true when handled (and answered later). */
  request(id: string | number, method: string, params: Record<string, unknown>): boolean;
  notification(method: string, params: Record<string, unknown>): void;
}

export const METHOD_NOT_FOUND = -32601;
export const NOT_SUPPORTED = 'Not supported by Stargaze.';

export class JsonRpc {
  private nextId = 0;
  private callbacks = new Map<
    string | number,
    { ok: (result: Record<string, unknown>) => void; error: (error: RpcError) => void }
  >();

  constructor(
    private readonly io: Pick<DriverIO, 'write'>,
    private readonly withVersion: boolean,
  ) {}

  private envelope(message: Record<string, unknown>): Record<string, unknown> {
    return this.withVersion ? { jsonrpc: '2.0', ...message } : message;
  }

  request(
    method: string,
    params: Record<string, unknown>,
    ok: (result: Record<string, unknown>) => void,
    error: (error: RpcError) => void,
  ): void {
    const id = this.nextId++;
    this.callbacks.set(id, { ok, error });
    this.io.write(this.envelope({ id, method, params }));
  }

  notify(method: string, params: Record<string, unknown>): void {
    this.io.write(this.envelope({ method, params }));
  }

  respond(id: string | number, result: Record<string, unknown>): void {
    this.io.write(this.envelope({ id, result }));
  }

  respondError(id: string | number, code: number, message: string): void {
    this.io.write(this.envelope({ id, error: { code, message } }));
  }

  /** Routes one line; unknown requests get a "method not found" error so no turn blocks. */
  line(text: string, handlers: RpcHandlers): void {
    const message = parseLine(text);
    if (!message) return;
    const id = message.id;
    const hasId = typeof id === 'string' || typeof id === 'number';
    const params = isRecord(message.params) ? message.params : {};
    if (typeof message.method === 'string') {
      if (!hasId) return handlers.notification(message.method, params);
      if (!handlers.request(id, message.method, params)) {
        this.respondError(id, METHOD_NOT_FOUND, NOT_SUPPORTED);
      }
      return;
    }
    if (!hasId) return;
    const callback = this.callbacks.get(id);
    if (!callback) return;
    this.callbacks.delete(id);
    if (isRecord(message.error)) {
      callback.error({
        code: typeof message.error.code === 'number' ? message.error.code : undefined,
        message:
          typeof message.error.message === 'string' ? message.error.message : 'Unknown error',
      });
    } else {
      callback.ok(isRecord(message.result) ? message.result : {});
    }
  }
}

export const str = (value: unknown): string => (typeof value === 'string' ? value : '');
