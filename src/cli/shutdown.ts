/** The parts of `process` that shutdown handling uses, so tests can pass a fake. */
export interface ShutdownProcess {
  once(event: 'SIGINT' | 'SIGTERM', listener: () => void): unknown;
  on(event: 'exit', listener: () => void): unknown;
  exit(code?: number): never | void;
}

/**
 * On Ctrl+C (SIGINT) or SIGTERM: stop the dashboard (watcher, server, record) and exit.
 * `onExit` runs on any other exit too, so the record is removed even after an error.
 */
export function installShutdown(
  stop: () => Promise<void>,
  onExit: () => void,
  proc: ShutdownProcess,
  out: (text: string) => void,
): void {
  const handle = () => {
    out('\nStopping Stargaze…\n');
    void stop().finally(() => proc.exit(0));
  };
  proc.once('SIGINT', handle);
  proc.once('SIGTERM', handle);
  proc.on('exit', onExit);
}
