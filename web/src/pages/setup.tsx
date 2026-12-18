import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { useLive } from '../api/hooks';
import { postJson } from '../api/post';
import type { InitResult, SetupResponse } from '../api/types';
import { AgentPicker, agentBody, SKILLS_DIRS, useAgentChoice } from '../components/agent-choice';
import { StarMark, Wordmark } from '../components/logo';

/*
 * Setup mode (add-project-onboarding D1-D3): the folder has no `openspec/` yet. The page
 * shows the full path, and runs the user's own `openspec init` only after a confirmation.
 */

export const INSTALL_LINE = 'npm install --global @fission-ai/openspec';

export function SetupPage({ setup, onDone }: { setup: SetupResponse; onDone: () => void }) {
  const live = useLive();
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<InitResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const choice = useAgentChoice();
  const skills = SKILLS_DIRS[choice.chosen ?? 'claude'];
  // Several agents are installed and none is chosen yet.
  const mustChoose =
    choice.chosen === null && (choice.agents?.some((agent) => agent.installed) ?? false);

  const run = async () => {
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const answer = await postJson<InitResult>('/api/setup/init', agentBody(choice));
      setResult(answer);
      if (answer.ok) {
        onDone();
        live.refetch(() => true);
      }
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div class="min-h-screen bg-surface text-text">
      <header class="border-b border-border">
        <div class="mx-auto flex max-w-3xl items-center gap-2 px-6 py-3">
          <StarMark size={22} />
          <Wordmark height={20} />
        </div>
      </header>
      <main class="mx-auto flex max-w-3xl flex-col gap-4 px-6 py-8">
        <h1 class="text-2xl font-semibold">Set up OpenSpec</h1>
        <p>This folder is not an OpenSpec project yet:</p>
        <p class="break-all font-mono text-lg" aria-label="Folder">
          {setup.folder}
        </p>
        {setup.cli ? (
          <>
            <p class="text-text-muted">
              Stargaze runs your own <code class="font-mono">openspec init</code> here. It creates{' '}
              <code class="font-mono">openspec/</code> and the OpenSpec skills for the agent in{' '}
              {skills.map((dir, index) => (
                <Fragment key={dir}>
                  {index > 0 && ' and '}
                  <code class="font-mono">{dir}</code>
                </Fragment>
              ))}
              . Then you describe the project, and the agent writes its steering and first proposal.
            </p>
            <div class="flex flex-wrap items-center gap-2 text-sm">
              <AgentPicker disabled={running} />
            </div>
            <button
              type="button"
              class="self-start rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast"
              disabled={running || mustChoose}
              onClick={() => void run()}
            >
              {running ? 'Setting up…' : 'Set up OpenSpec here'}
            </button>
          </>
        ) : (
          <div role="alert" class="flex flex-col gap-2">
            <p class="text-warning">The OpenSpec CLI was not found. Install it, then reload:</p>
            <code class="self-start rounded-sm border border-border-subtle px-1.5 font-mono">
              {INSTALL_LINE}
            </code>
          </div>
        )}
        {running && <p role="status">Running openspec init…</p>}
        {error && (
          <p role="alert" class="text-warning">
            {error}
          </p>
        )}
        {result && !result.ok && (
          <div role="alert" class="flex flex-col gap-2">
            <p class="text-warning">Setup failed: {result.error}</p>
            {result.output && (
              <pre class="overflow-x-auto whitespace-pre-wrap rounded-md border border-border-subtle p-2 font-mono text-xs">
                {result.output}
              </pre>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
