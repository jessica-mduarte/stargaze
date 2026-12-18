# Proposal

## Why

Stargaze is for developers who already know architecture, and it should lead them to use OpenSpec well. Today a new project gets no help at all:
- `stargaze` refuses to start without an `openspec/` folder.
- Nothing helps write the steering in `openspec/config.yaml`, the project context every artifact is planned against.
- The "New change" form takes free text, so proposals start from whatever the user happened to type.

With the dashboard session in place (add-dashboard-session), the dashboard can now guide the start of a project end to end, and the agent still writes all the content.

## What Changes

- **Set up a project from the dashboard:**
  - `stargaze` in a folder with no OpenSpec project starts the dashboard in a setup mode instead of exiting.
  - The setup page shows the folder and, after the user confirms, runs the user's own `openspec init`.
  - Home folders and drive roots are still refused.
- **Onboarding questionnaire:** offered after setup and whenever `config.yaml` has no project context.
  - **Required:** what the product is and who it is for, and a **Features** section describing everything the application must do.
  - **Optional, never required:** stack, architecture style, patterns, constraints, testing, and the language for artifacts.
  - The answers go to the agent as one request.
  - The agent writes `context` (and `rules` when the answers imply them) in `config.yaml`. The context holds constraints only, never the feature list.
  - The agent then proposes the first change, with the features as its capabilities.
  - When stack or architecture are not given, the agent suggests them in that change's `design.md`, with the alternatives, for the user to approve.
- **Short tutorial:**
  - Five steps on first use: steering, propose, review, apply, archive, each with a line on the good practice behind it.
  - The user can dismiss it for good and reopen it from the dashboard.
  - It is kept in the browser only.
- **Structured "New change" form:**
  - Fields: Problem (required), Scope (required), Out of scope (optional), Constraints (optional), replacing the single free-text box.
  - The request text is these fields as Markdown headings, so the agent gets the same shape every time.
- The "`openspec init` from the dashboard" change planned for the end of v1 is replaced by this one.

## Capabilities

### New Capabilities
- `project-onboarding`: setting up OpenSpec in a folder from the dashboard, the steering questionnaire and the request it sends, and the tutorial.

### Modified Capabilities
- `dashboard-launch`: "Clear message when no OpenSpec root exists" becomes the setup mode.
- `agent-requests`: "Request kinds" adds the onboarding request and the structured propose form.

## Impact

- **Code:**
  - `src/cli/launch.ts`: start in setup mode.
  - `src/server/server.ts`: setup routes, and the switch to the full dashboard after `init`.
  - `src/stargaze/openspec-cli.ts`: run `openspec init`.
  - `src/stargaze/requests.ts` and `src/stargaze/inbox.ts`: the `onboard` kind and its message.
  - Steering detection in the reader.
  - Web: a setup page, the questionnaire, the tutorial, and the structured propose form in `web/src/components/requests.tsx`.
- **Files Stargaze changes in user projects:** only through `openspec init`, a CLI action the user confirms on the setup page. It writes `openspec/`, `.claude/skills/` and `.agents/skills/`, like running `openspec init --tools claude --scope project` by hand. `config.yaml` content is written by the agent.
- **Depends on:**
  - add-dashboard-session (archived): answers reach the agent through the dashboard session first, the inbox otherwise.
  - add-dashboard-actions (archived): runs the `openspec` CLI safely.
- **Affects:**
  - add-practice-guidance (planned next): its steering checks reuse this change's steering detection.
  - add-visual-design: its delta for "Empty and warning states" must offer the onboarding on an empty project. Its screen inventory gains the setup page, the questionnaire and the tutorial.
  - The v1 order in `openspec/config.yaml`.
- **Lightweight:**
  - No new dependency.
  - No background work: steering detection reads `config.yaml` when the project is read, which already happens.
  - Setup mode serves the same bundle.
  - Web JavaScript grows by an estimated 2–3 KB gzip for the three new screens. The bundle is at 48.4 of 50 KB, so this may need a small budget raise, measured during apply and approved by the user before `size-budget.json` changes.
