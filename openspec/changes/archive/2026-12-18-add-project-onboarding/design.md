# Design

## Context

- `launch` exits when `findOpenSpecRoot` finds no `openspec/` folder.
- The server is built around one root:
  - a `ProjectReader`;
  - a chokidar watcher on `openspec/`;
  - the request queue in `openspec/.stargaze/`;
  - the dashboard session, whose working folder is the root.
- `openspec init --tools claude --scope project --no-animation`, run with stdin closed, finishes without asking anything (tried 2026-12-18, OpenSpec 2.3.0). It writes:
  - `openspec/config.yaml`, with `schema: spec-driven` and only comments for context, rules and operations;
  - `openspec/specs/` and `openspec/changes/archive/`;
  - the OpenSpec skills in `.claude/skills/` and `.agents/skills/`.
- With `--language X` it also writes a `context` holding just the language. That would make the steering look present, so Stargaze does not pass it (D3).
- OpenSpec's own guidance in the generated `config.yaml`: the context holds only constraints an agent cannot infer from the code; general documentation stays out. The context is sent with every artifact instruction, so whatever goes in is paid for in tokens on every artifact.
- Archiving already runs the `openspec` CLI safely (`src/server/archive.ts`: `spawn`, no shell, the found command).

## Goals / Non-Goals

**Goals:**
- A folder becomes a steered OpenSpec project with a first proposal, using only the dashboard.
- Every word of steering and proposal is written by the agent and reviewed by the user.

**Non-Goals:**
- Choosing OpenSpec tools other than Claude Code during setup. Users of other tools run `openspec init` themselves.
- Editing an existing context from the dashboard. Keeping the steering current belongs to add-practice-guidance.
- Translating the dashboard or the tutorial.

## Decisions

### D1. One server; setup mode is read from disk
- The server is created for the folder even without `openspec/`.
- Setup mode means `<root>/openspec` does not exist, checked on each `/api/setup` request.
- The watcher starts when `openspec/` appears: right after a successful `init`, or at startup when it already exists.
- `GET /api/setup` returns `{ setup, folder, cli }`. While `setup` is true, the web app shows only the setup page, and every project API answers 409.
- **Alternative:** a small setup server, swapped for the full server after `init` on the same port. Rejected: the page token changes, a reload is needed, and another program can take the port in between.

### D2. Where setup mode is refused
- Setup mode is refused when the folder resolves to `os.homedir()` or to the root of its drive (`parse(folder).root === folder`). There `launch` exits as before.
- Other folders are allowed; the setup page shows the full path in large type before the user confirms.

### D3. Running `openspec init`
- `POST /api/setup/init` takes no body. It runs `openspec init --tools claude --scope project --no-animation` in the folder:
  - stdin closed, no shell, 120 s timeout;
  - the command is found with `findOpenSpecCli`, as for archive.
- The output is kept and shown on failure, as archive does.
- **Request rules:**
  - Answers 409 if `openspec/` already exists (another tab finished first).
  - Answers 503 when no CLI is found.
  - Only one run at a time.
- `--scope project` keeps the skills in the repository, so the user's team gets the same skills from git.
- The artifact language is not passed as `--language`: it goes in the questionnaire, and the agent writes it into the context (D5). The context therefore stays empty until the agent writes the steering.

### D4. Steering detection
- `loadProjectConfig` also reports `context`: the trimmed string, or empty.
- `/api/project` gains `steering: boolean`, true when that string is not empty.
- No extra file reads: the config is already read with the project.

### D5. The onboarding request
- A new request kind, `onboard`, with no change. It goes through the existing queue, so it reaches the dashboard session first and a connected terminal session otherwise.
- **The request text:** the answers as Markdown, one `## <field>` heading per filled field, in the questionnaire's order.
- **The workflow line** carries the instructions to the agent in a few sentences:
  > Set up this project's OpenSpec steering from the answers below. In `openspec/config.yaml`, write `context` with only what an agent cannot infer from the code (the product in one or two sentences, the artifact language if given, and any stack, architecture, patterns, constraints and testing given) and add `rules` if the answers imply them; do not put the feature list in the context. Then use openspec-propose for the project's first change, with the features as its capabilities and requirements. If stack or architecture are not given, suggest them in that change's design.md with the alternatives considered, for me to approve.
- The fixed instruction costs about 110 tokens, sent once.
- **Alternative:** a dedicated skill. Rejected: it would need installing, and it costs more than a one-time message.

### D6. Questionnaire fields
| Field | Required | Hint |
|---|---|---|
| Product | yes | What it is and who uses it, in a few sentences |
| Features | yes | Everything the application must do, one feature per line, with its main rules |
| Stack | no | Languages, frameworks, database, hosting |
| Architecture | no | Style and boundaries, for example hexagonal or a modular monolith |
| Patterns | no | Patterns and conventions every change must follow |
| Constraints | no | What must never happen: compliance, performance, compatibility |
| Testing | no | How changes are tested and what counts as done |
| Artifact language | no | For example, Brazilian Portuguese |

- **Where it lives:** the `/onboarding` route. The home page shows "Set up the project's steering" while `steering` is false, and setup success navigates there.
- **Leaving the page:** a draft is kept in `sessionStorage`, so an accidental reload loses nothing; nothing is written to the project.

### D7. Tutorial
- A dialog with five steps (steering, propose, review, apply, archive), Next and Back, "Close" and "Don't show again".
- `localStorage` key `stargaze.tutorial`, set to `dismissed`; with no key it opens once per page load on the home page.
- A "Guide" button in the top bar reopens it.
- The text is static in the bundle, about 1 KB gzip.

### D8. Structured new change form
- Four fields, each with a hint. Problem and Scope are required.
- The text sent is `## Problem\n…\n\n## Scope\n…`, plus `## Out of scope` and `## Constraints` when filled.
- The server does not parse it. A propose request still has free text, so terminal and older requests keep working.
- **Alternative:** one free-text box with a template pre-filled. Rejected: easy to send with the placeholders still in it, and required fields cannot be enforced.

## End to end (task 5.3)

Run on 2026-12-18 on Windows with OpenSpec 2.3.0 and Claude Code 2.1.352, through the server API, in an empty folder (`bakery`):
- **Setup:** `/api/setup` reported setup mode. `init` succeeded in about 1 s, and the server left setup mode with `steering: false`.
- **Onboarding:** Product and four Features only, stack and architecture left empty. Delivered to the dashboard session, the request was marked done when its turn ended, about 2.5 minutes later. The estimated cost was 0.84 USD.
- **Context:** the agent wrote two lines in `config.yaml`, the product only, with no feature list.
- **First change:** `add-bakery-pickup-shop`, passing `validate --strict`.
  - Specs: one capability per feature group (`menu-management`, `customer-ordering`, `online-payment`, `order-fulfillment`).
  - Design: the stack (TypeScript, Next.js, PostgreSQL) and the architecture (modular monolith) marked "pending approval", each with alternatives. It also notes that the chosen stack goes into the context once approved.
- **Noted for add-practice-guidance:** the turn asked for 17 permissions (shell commands, writes, one skill). Each was answered in the dashboard. "Allow, and accept edits for this session" on the first write would remove most of them. The tutorial's Apply step could say so.

## CI (task 5.4)

Lint, tests, size and the package smoke test pass on Ubuntu and Windows (2026-12-18). The first run timed out on both: the smoke test still expected `stargaze` to exit in a folder without OpenSpec. It now checks setup mode instead.

## Risks / Trade-offs

- [The user runs `stargaze` in the wrong folder and sets it up] → The full path is shown in large type and must be confirmed. Home folders and drive roots are refused (D2). `init` creates no file outside `openspec/`, `.claude/` and `.agents/`.
- [A future `openspec init` asks a question even with stdin closed] → The 120 s timeout ends it and the page shows the output. The CI archive test already pins the CLI version, so a new test runs `init` with the real CLI as well.
- [The agent puts the feature list in the context anyway] → The message says not to. add-practice-guidance's steering check flags an oversized context.
- [Bundle budget] → Measured in task 5.2: web JavaScript went from 48.4 to 51.4 KB gzip. On 2026-12-18 the user approved raising the budget to 54 KB (55,296 bytes in `size-budget.json`), which also covers add-practice-guidance's estimated 1–2 KB.

## Migration Plan

- Nothing to migrate.
- The v1 order in `openspec/config.yaml` changes:
  - add-project-onboarding and add-practice-guidance go before add-visual-design;
  - the line about "`openspec init` from the dashboard" at the end of v1 is removed, since this change replaces it.
