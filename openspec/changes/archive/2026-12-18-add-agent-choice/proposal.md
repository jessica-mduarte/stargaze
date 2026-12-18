## Why

The dashboard session runs only Claude Code, so a developer who works with another coding agent cannot use Stargaze without a terminal. Cursor and OpenCode speak the open Agent Client Protocol (ACP), and Codex ships its own `codex app-server`: all three can be driven over stdin and stdout like Claude Code, with nothing extra to install. Supporting them now, before `add-visual-design`, lets the visual design draw the agent choice in the setup page, the top bar and the conversation panel.

## What Changes

- The dashboard session can run one of four agents the user already has installed and logged in: Claude Code (its current stream-json path), Cursor (`cursor-agent acp`), OpenCode (`opencode acp`) or Codex (`codex app-server`).
- `GET /api/agents` lists the four agents and which of them are installed, found the same way as the `openspec` CLI. No process is started to find out.
- The user picks the agent in the dashboard, beside **Start session**; when only one is installed it is picked already. The choice is remembered in the browser for that project. There is no configuration file.
- **Setup** runs `openspec init --tools <agent>` for the chosen agent, so the OpenSpec skills land in that agent's folder.
- Permission prompts from every agent show in the same panel with **Allow** and **Deny**, plus the broader choices the agent offers (for example "for this session"). Questions with choices stay a Claude Code feature.
- Stop, idle stop, interrupt, unexpected exit and the queued messages behave the same for every agent.
- Stargaze implements the small client part of ACP and of the Codex app-server protocol itself: no SDK and no new dependency.
- `stargaze connect` stays a Claude Code feature, and the dashboard shows the `connect` line only when the chosen agent is Claude Code. `stargaze request wait` keeps serving any agent.
- Every agent is tested with a fake program that speaks its protocol. Only Claude Code is tested end to end with a real account.

## Capabilities

### New Capabilities

- `agent-choice`: which coding agents the dashboard can run, how installed agents are found, how the user picks one and how the choice is remembered.

### Modified Capabilities

- `agent-session`: the session runs the chosen agent instead of Claude Code only. Start, missing program, unexpected exit, permissions, broader choices and questions are described for any agent.
- `project-onboarding`: setup passes the chosen agent to `openspec init --tools`.
- `agent-requests`: the connection status shows the `connect` line only for Claude Code.

## Impact

- Code: `src/stargaze/session.ts` split into a session core and one driver per protocol (`claude`, `acp`, `codex`). New `src/stargaze/agents.ts` (the agent list and detection), changes in `src/server/server.ts` (`GET /api/agents`, an `agent` field on `/api/session/start` and `/api/setup/init`) and `src/server/setup.ts`. Web: an agent picker beside **Start session** and on the setup page, and the connection status.
- Tests: fake ACP and Codex agents under `test/fixtures/`, driver tests, API tests, and web tests.
- Docs: README, `docs/actions.md`, `docs/guidance.md`.
- Depends on `add-dashboard-session` and `add-project-onboarding` (archived). Comes before `add-visual-design`, whose inventory gains the agent picker. The planned v1 order in `openspec/config.yaml` gains this change.
- Lightweight: no new dependency, no bundled asset, no background work. Detection only looks for files on the PATH when the dashboard asks. The web bundle grows by the picker (estimated under 1 KB gzipped).
