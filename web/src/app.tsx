import type { ComponentChildren } from 'preact';
import { useEffect, useMemo } from 'preact/hooks';
import { Link, Route, Router, Switch, useRoute } from 'wouter-preact';
import { useHashLocation } from 'wouter-preact/use-hash-location';
import { LiveContext, useApi, useConnection } from './api/hooks';
import { LiveData, type LiveOptions } from './api/live';
import type { ProjectResponse } from './api/types';

export interface AppProps {
  /** Overrides for tests: a fake event stream and fetch. */
  live?: LiveOptions;
}

export function App({ live: options }: AppProps) {
  const live = useMemo(() => new LiveData(options), [options]);
  useEffect(() => {
    live.start();
    return () => live.stop();
  }, [live]);

  return (
    <LiveContext.Provider value={live}>
      <Router hook={useHashLocation}>
        <Shell>
          <Switch>
            <Route path="/">
              <Placeholder title="Changes" />
            </Route>
            <Route path="/changes/:id">
              {(params) => <Placeholder title={`Change ${params.id}`} />}
            </Route>
            <Route path="/specs">
              <Placeholder title="Specs" />
            </Route>
            <Route path="/history">
              <Placeholder title="History" />
            </Route>
            <Route path="/history/:id">
              {(params) => <Placeholder title={`Archived change ${params.id}`} />}
            </Route>
            <Route>
              <Placeholder title="Page not found" />
            </Route>
          </Switch>
        </Shell>
      </Router>
    </LiveContext.Provider>
  );
}

function Shell({ children }: { children: ComponentChildren }) {
  const project = useApi<ProjectResponse>('/api/project');
  const connection = useConnection();

  return (
    <div class="min-h-screen bg-surface text-text">
      <header class="border-b border-border">
        <nav class="mx-auto flex max-w-5xl items-center gap-6 px-6 py-3" aria-label="Main">
          <Link href="/" class="font-semibold">
            Stargaze
          </Link>
          {project.data && <span class="text-text-muted">{project.data.name}</span>}
          <div class="ml-auto flex gap-4">
            <NavLink href="/">Changes</NavLink>
            <NavLink href="/specs">Specs</NavLink>
            <NavLink href="/history">History</NavLink>
          </div>
        </nav>
      </header>

      {connection === 'reconnecting' && (
        <Notice>Lost the connection to Stargaze. Reconnecting…</Notice>
      )}
      {project.data?.store && (
        <Notice>
          This project's config declares the store "{project.data.store}". Changes kept in an
          OpenSpec store are not shown in this version; the changes in this folder are.
        </Notice>
      )}
      {project.error && !project.data && (
        <Notice>Could not load the project: {project.error}</Notice>
      )}

      <main class="mx-auto max-w-5xl px-6 py-6">{children}</main>
    </div>
  );
}

function NavLink({ href, children }: { href: string; children: ComponentChildren }) {
  const [active] = useRoute(href === '/' ? '/' : `${href}/*?`);
  return (
    <Link
      href={href}
      class={active ? 'text-accent' : 'text-text-muted'}
      aria-current={active ? 'page' : undefined}
    >
      {children}
    </Link>
  );
}

function Notice({ children }: { children: ComponentChildren }) {
  return (
    <div
      role="status"
      class="border-b border-border bg-surface-muted px-6 py-2 text-sm text-warning"
    >
      <p class="mx-auto max-w-5xl">{children}</p>
    </div>
  );
}

/** Stands in for the pages built in tasks 4.2 to 4.5. */
function Placeholder({ title }: { title: string }) {
  return <h1 class="text-2xl font-semibold">{title}</h1>;
}
