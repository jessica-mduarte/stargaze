import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Link, Route, Router, Switch, useLocation, useRoute } from 'wouter-preact';
import { useHashLocation } from 'wouter-preact/use-hash-location';
import { LiveContext, useApi, useConnection } from './api/hooks';
import { LiveData, type LiveOptions } from './api/live';
import type { ProjectResponse, SetupResponse } from './api/types';
import { ColorModeToggle } from './components/color-mode';
import { StarMark, Wordmark } from './components/logo';
import { StarField } from './components/star-field';
import { Tutorial, tutorialDismissed } from './components/tutorial';
import { GuidedSetup, GuidedSetupContext } from './components/guided-setup';
import { NotificationToggle, useReviewNotifications } from './components/notifications';
import { AgentStatusLine } from './components/requests';
import { AgentChoiceProvider } from './components/agent-choice';
import { SessionPanel, SessionPanelProvider } from './components/session';
import { ChangePage } from './pages/change';
import { ChangeDocumentPage, SpecDocumentPage } from './pages/document';
import { GroupPage } from './pages/group';
import { HistoryPage } from './pages/history';
import { HomePage } from './pages/home';
import { ChangeLogPage } from './pages/log';
import { LogsPage } from './pages/logs';
import { OnboardingPage } from './pages/onboarding';
import { SetupPage } from './pages/setup';
import { SpecsPage } from './pages/specs';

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
        <SetupGate>
          <Shell>
            <Switch>
              <Route path="/">
                <HomePage />
              </Route>
              <Route path="/changes/:id">{(params) => <ChangePage id={params.id} />}</Route>
              <Route path="/changes/:id/log">{(params) => <ChangeLogPage id={params.id} />}</Route>
              <Route path="/changes/:id/docs/*">
                {(params) => <ChangeDocumentPage id={params.id} path={params['*']} />}
              </Route>
              <Route path="/groups/:id">{(params) => <GroupPage id={params.id} />}</Route>
              <Route path="/onboarding">
                <OnboardingPage />
              </Route>
              <Route path="/specs">
                <SpecsPage />
              </Route>
              <Route path="/specs/*">{(params) => <SpecDocumentPage id={params['*']} />}</Route>
              <Route path="/history">
                <HistoryPage />
              </Route>
              <Route path="/logs">
                <LogsPage />
              </Route>
              <Route path="/history/:id">
                {(params) => <ChangePage id={params.id} archived />}
              </Route>
              <Route path="/history/:id/log">
                {(params) => <ChangeLogPage id={params.id} archived />}
              </Route>
              <Route path="/history/:id/docs/*">
                {(params) => <ChangeDocumentPage id={params.id} path={params['*']} archived />}
              </Route>
              <Route>
                <Placeholder title="Page not found" />
              </Route>
            </Switch>
          </Shell>
        </SetupGate>
      </Router>
    </LiveContext.Provider>
  );
}

/**
 * Shows the setup page while the folder has no OpenSpec project, and the dashboard once it
 * has one. After a setup, the questionnaire opens.
 */
function SetupGate({ children }: { children: ComponentChildren }) {
  const setup = useApi<SetupResponse>('/api/setup');
  const [, navigate] = useLocation();
  if (!setup.data) {
    return setup.error ? <Notice>Could not reach Stargaze: {setup.error}</Notice> : null;
  }
  return (
    <AgentChoiceProvider folder={setup.data.folder}>
      {setup.data.setup ? (
        <SetupPage setup={setup.data} onDone={() => navigate('/onboarding')} />
      ) : (
        children
      )}
    </AgentChoiceProvider>
  );
}

function Shell({ children }: { children: ComponentChildren }) {
  const project = useApi<ProjectResponse>('/api/project');
  const connection = useConnection();
  const [location, navigate] = useLocation();
  useReviewNotifications(project.data?.changes, navigate);
  // Opens once per page load on the home page until dismissed for good.
  const [guide, setGuide] = useState(() => location === '/' && !tutorialDismissed());
  const [setupOpen, setSetupOpen] = useState(false);
  // The guided setup is offered only in an empty project: no steering, no active or archived
  // change, no spec (add-guided-setup D1).
  const data = project.data;
  const empty = Boolean(
    data &&
    !data.steering &&
    data.changes.length === 0 &&
    data.summary.specs === 0 &&
    data.summary.archived === 0,
  );
  const openSetup = () => {
    setGuide(false);
    setSetupOpen(true);
  };

  return (
    <GuidedSetupContext.Provider value={{ available: empty, open: openSetup }}>
      <SessionPanelProvider>
        <div class="min-h-screen bg-surface text-text">
          <StarField />
          <header class="relative z-10 border-b border-border bg-surface">
            <nav class="mx-auto flex max-w-5xl items-center gap-6 px-6 py-3" aria-label="Main">
              <Link href="/" class="flex items-center gap-2">
                <StarMark size={22} />
                <Wordmark height={20} />
              </Link>
              {project.data && <span class="text-text-muted">{project.data.name}</span>}
              <div class="ml-auto flex gap-4">
                <NavLink href="/">Changes</NavLink>
                <NavLink href="/specs">Specs</NavLink>
                <NavLink href="/history">History</NavLink>
                <NavLink href="/logs">Logs</NavLink>
                <button type="button" class="text-text-muted" onClick={() => setGuide(true)}>
                  Guide
                </button>
                <NotificationToggle />
                <ColorModeToggle />
              </div>
            </nav>
            <div class="mx-auto max-w-5xl px-6 pb-2">
              <AgentStatusLine />
            </div>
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
          <SessionPanel />
          {guide && (
            <Tutorial onClose={() => setGuide(false)} onSetUp={empty ? openSetup : undefined} />
          )}
          {setupOpen && <GuidedSetup onClose={() => setSetupOpen(false)} />}
        </div>
      </SessionPanelProvider>
    </GuidedSetupContext.Provider>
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

/** A plain heading for unknown routes. */
function Placeholder({ title }: { title: string }) {
  return <h1 class="text-2xl font-semibold">{title}</h1>;
}
