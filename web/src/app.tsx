import type { ComponentChildren, ComponentType } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Link, Route, Router, Switch, useLocation } from 'wouter-preact';
import { useHashLocation } from 'wouter-preact/use-hash-location';
import { LiveContext, useApi, useConnection } from './api/hooks';
import { LiveData, type LiveOptions } from './api/live';
import type { ProjectResponse, SetupResponse } from './api/types';
import { ColorModeToggle } from './components/color-mode';
import { EyeMark, Wordmark } from './components/logo';
import { StarField } from './components/star-field';
import { Tutorial, tutorialDismissed } from './components/tutorial';
import { GuidedSetup, GuidedSetupContext } from './components/guided-setup';
import { NotificationToggle, useReviewNotifications } from './components/notifications';
import { AgentChoiceProvider } from './components/agent-choice';
import { SessionButton, SessionPanel, SessionPanelProvider } from './components/session';
import { Icon } from './theme/icons';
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
              <Route path="/project">
                <ProjectRoute />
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
  const [menuOpen, setMenuOpen] = useState(false);
  const name = project.data?.name;
  // The tab names the project, so several dashboards can be told apart.
  useEffect(() => {
    document.title = name ? `${name} · Stargaze` : 'Stargaze';
  }, [name]);
  // A page change closes the narrow-window menu.
  useEffect(() => setMenuOpen(false), [location]);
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
          <TopBar
            project={project.data?.name}
            menuOpen={menuOpen}
            setMenuOpen={setMenuOpen}
            onGuide={() => setGuide(true)}
          />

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

          <div class="flex items-start">
            <aside
              aria-label="Sections"
              class="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-56 shrink-0 flex-col gap-1 overflow-y-auto border-r border-border-subtle px-3 py-6 lg:flex"
            >
              <nav aria-label="Main" class="flex flex-col gap-1">
                <Sections />
              </nav>
            </aside>
            <main class="@container min-w-0 flex-1 px-4 py-6 sm:px-6 lg:py-8">
              <div class="relative mx-auto max-w-[72rem]">
                <StarField />
                {children}
              </div>
            </main>
            <SessionPanel />
          </div>
          {guide && (
            <Tutorial onClose={() => setGuide(false)} onSetUp={empty ? openSetup : undefined} />
          )}
          {setupOpen && <GuidedSetup onClose={() => setSetupOpen(false)} />}
        </div>
      </SessionPanelProvider>
    </GuidedSetupContext.Provider>
  );
}

/*
 * The top bar: the logo and the project name, then the session button, Guide, notifications and
 * the color mode switch. The sections are in the sidebar. Below 1024 px there is no sidebar,
 * and the sections and the last three controls are in a menu.
 */
function TopBar({
  project,
  menuOpen,
  setMenuOpen,
  onGuide,
}: {
  project: string | undefined;
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
  onGuide: () => void;
}) {
  const extras = (
    <>
      <button
        type="button"
        class="rounded-md border border-border-subtle px-2 py-0.5 text-sm"
        onClick={onGuide}
      >
        Guide
      </button>
      <NotificationToggle />
      <ColorModeToggle />
    </>
  );
  return (
    <header class="sticky top-0 z-20 border-b border-border-subtle bg-surface">
      <div class="flex h-14 items-center gap-4 px-4 sm:px-6 lg:gap-6">
        <Link href="/" class="flex shrink-0 items-center gap-2">
          <EyeMark size={22} />
          <Wordmark height={20} />
        </Link>
        {project && <span class="truncate text-sm text-text-muted">{project}</span>}
        <div class="ml-auto flex shrink-0 items-center gap-3">
          <SessionButton />
          <div class="hidden items-center gap-3 lg:flex">{extras}</div>
          <button
            type="button"
            class="rounded-md p-1 lg:hidden"
            aria-label="Menu"
            aria-expanded={menuOpen}
            aria-controls="narrow-menu"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <Icon name={menuOpen ? 'x' : 'menu'} size={22} />
          </button>
        </div>
      </div>
      {menuOpen && (
        <div
          id="narrow-menu"
          class="flex flex-col gap-3 border-t border-border-subtle px-4 py-3 lg:hidden"
        >
          <nav aria-label="Main" class="flex flex-col gap-1">
            <Sections />
          </nav>
          <div class="flex flex-wrap items-center gap-3">{extras}</div>
        </div>
      )}
    </header>
  );
}

/** The sections, each marked current on its own pages and the pages below it. */
const SECTIONS: { href: string; label: string; paths: RegExp }[] = [
  { href: '/', label: 'Home', paths: /^\/(?:$|changes\/|groups\/|onboarding$)/ },
  { href: '/specs', label: 'Specs', paths: /^\/specs(?:$|\/)/ },
  { href: '/history', label: 'History', paths: /^\/history(?:$|\/)/ },
  { href: '/logs', label: 'Logs', paths: /^\/logs$/ },
  { href: '/project', label: 'Project', paths: /^\/project$/ },
];

function Sections() {
  const [location] = useLocation();
  return (
    <>
      {SECTIONS.map(({ href, label, paths }) => {
        const current = paths.test(location);
        return (
          <Link
            key={href}
            href={href}
            class={`rounded-md px-2.5 py-1 ${current ? 'bg-surface-muted font-semibold text-text' : 'text-text-muted'}`}
            aria-current={current ? 'page' : undefined}
          >
            {label}
          </Link>
        );
      })}
    </>
  );
}

function Notice({ children }: { children: ComponentChildren }) {
  return (
    <div
      role="status"
      class="border-b border-border bg-surface-muted px-6 py-2 text-sm text-warning"
    >
      <p class="mx-auto max-w-[72rem]">{children}</p>
    </div>
  );
}

/** The Project page is fetched when first opened, so it stays out of the main bundle. */
function ProjectRoute() {
  const [Page, setPage] = useState<ComponentType | null>(null);
  useEffect(() => {
    void import('./pages/project').then((module) => setPage(() => module.ProjectPage));
  }, []);
  return Page ? <Page /> : <p class="text-text-muted">Loading…</p>;
}

/** A plain heading for unknown routes. */
function Placeholder({ title }: { title: string }) {
  return <h1 class="text-2xl font-semibold">{title}</h1>;
}
