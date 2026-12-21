# Stargaze

Stargaze is a live web dashboard for [OpenSpec](https://github.com/Fission-AI/OpenSpec) projects.

> **Status:** under active development. The dashboard, approvals, implementation logs, change groups and agent actions work, with light and dark modes. Built features are specified in [`openspec/specs/`](openspec/specs/), planned ones in [`openspec/changes/`](openspec/changes/).

## Principles

1. **Simple setup.** One command in the project opens the dashboard: no configuration files, no MCP server, no project conversion.
2. **No extra tokens.** The dashboard reads the project files directly; the agent never reports progress just to update a page.
3. **Compatible with existing projects.** It works with projects that already use OpenSpec and respects the flexibility of its workflow.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.png">
  <img alt="The Stargaze home page: changes grouped by state, each with its next step, task progress, spec impact and documents" src="docs/images/home-light.png">
</picture>

## Features

- **Progress overview:** every change, its planning status and task progress, updated live while the agent works.
- **Document viewer:** proposals, designs, tasks and specs rendered as readable pages.
- **Approvals:** review a plan in the browser, comment on specific lines, then approve it or request changes. The agent waits for the decision with one command. See [`docs/approvals.md`](docs/approvals.md).
- **Implementation logs:** the files each task changed, recorded from git when the task is checked off, without touching commits, branches or the staging area. See [`docs/logs.md`](docs/logs.md).
- **Change groups:** related changes (a release, a milestone) shown together, with their combined progress and the next change to work on. See [`docs/groups.md`](docs/groups.md).
- **Agent actions:** propose, explore, revise, implement and verify from the dashboard, through an agent session run by the dashboard or one you connect. Archiving runs the OpenSpec CLI directly, with no agent and no tokens. See [`docs/actions.md`](docs/actions.md).
- **Project setup and practice guidance:** OpenSpec setup from the dashboard, an onboarding questionnaire that produces the project's steering and first change, a short guide to the OpenSpec cycle, project health checks, strict validation on demand and the next step for each change. See [`docs/guidance.md`](docs/guidance.md).

Once published to npm, it will run with:

```bash
# inside any OpenSpec project
npx openspec-stargaze
```

## Quick start

Stargaze is not on npm yet, so for now you run it from a clone. You need Node.js 22 or newer.

```bash
git clone https://github.com/jessica-mduarte/stargaze.git
cd stargaze
npm install
npm run build
```

Then start it from inside any OpenSpec project, or pass the project's path:

```bash
node path/to/stargaze/dist/cli/index.js
node path/to/stargaze/dist/cli/index.js path/to/your-project
```

Stargaze looks for an `openspec/` folder in that folder or one of its parents, prints the dashboard's address (`http://127.0.0.1:4747/` unless that port is busy) and opens it in your browser. If none is found, the dashboard opens a setup page for the folder instead (see [`docs/guidance.md`](docs/guidance.md)); your home folder and drive roots are never set up. Press Ctrl+C to stop it. Running it again in the same project while it is open just opens the running dashboard.

The dashboard follows the system's light or dark mode; the switch at the right of the top bar changes it, and the browser remembers the choice.

The npm package is about 180 kB (520 kB unpacked). About 45 kB of that is the visual design: the JetBrains Mono font (31 kB), the icons, the favicons and their licenses. All of it is served by Stargaze itself, so the dashboard works offline and loads nothing from other hosts.

### Options

| Option          | What it does                                              |
| --------------- | --------------------------------------------------------- |
| `[path]`        | Project folder to open (default: the current folder)      |
| `--port <n>`    | Use exactly this port; stops with an error if it is taken |
| `--no-open`     | Print the address without opening a browser               |
| `-h, --help`    | Show the help                                             |
| `-v, --version` | Show the version                                          |

### Commands for agents

```bash
stargaze approval wait <change> --timeout 90s   # 0 approved, 2 still waiting, 3 changes requested
stargaze approval status <change>               # one line, returns at once
stargaze log <change> <task> "<note>"           # optional note on a task's log entry
```

`stargaze init` shows a one-line instruction for agents and, after confirmation, adds it to `openspec/config.yaml`, where OpenSpec passes it to agents when they implement.

## Connecting the agent

**Start session** runs the user's own coding agent for the project inside the dashboard: the conversation, each step, and **Allow** or **Deny** for what the agent wants to do, with no terminal. It starts only on request and stops when asked, after an idle hour, or with the dashboard. A message uses the same tokens as typing it in a terminal.

Supported agents, each through the program already installed and logged in, with nothing else to install:

| Agent       | Program            | Tested                                  |
| ----------- | ------------------ | --------------------------------------- |
| Claude Code | `claude`           | end to end, with a real account         |
| Cursor      | `cursor-agent acp` | against the Agent Client Protocol (ACP) |
| OpenCode    | `opencode acp`     | against the Agent Client Protocol (ACP) |
| Codex       | `codex app-server` | against the Codex app-server protocol   |

The agent is chosen beside **Start session** and on the setup page; with only one installed, it is chosen already. The choice is kept in the browser for each project, and no file is written for it.

A Claude Code session already open in a terminal can be connected instead, by typing this in it:

```text
! npx openspec-stargaze connect
```

The `!` runs the command in the session's shell without the model, so it costs nothing. Requests sent while no session is connected wait in a queue. A new `connect` replaces the previous session; `stargaze disconnect` stops it. Agent sessions that cannot receive messages from outside can serve the queue with `stargaze request wait`.

## Data and privacy

- **Project files:** Stargaze never changes plan files, specs or code, and never commits, stages or stashes anything. It writes only in `.stargaze/` folders: implementation logs and review files in each change's folder, and sent requests in `openspec/.stargaze/requests/` (consider adding that folder to `.gitignore`). Other files change only after confirmation: `stargaze init` adds one line to `openspec/config.yaml`, **Archive** runs `openspec archive`, and **Setup** runs `openspec init`. Change groups are only read from `openspec/.stargaze/groups.yaml`.
- **Git:** measuring what changed for a task leaves unreferenced objects in `.git/objects`, which git's normal cleanup removes. Without git, logs are kept without file statistics.
- **Programs:** the OpenSpec CLI for setup, validation and archiving, and the user's own coding agent while a dashboard session runs. Both run only on request. Finding which agents are installed only looks for their programs and runs none of them.
- **Outside the project:** `stargaze connect` stores the connected session's address in `~/.stargaze/connections/`, readable only by the user. Stargaze also keeps a small file in the system temp folder (`stargaze/<id>.json`) while a dashboard runs, and a short-lived copy of git's index there while a log entry is measured.
- **Network:** no telemetry and no update checks. The only requests go to `127.0.0.1`: to Stargaze itself, to detect a running dashboard, and to the connected agent session's local inbox when a request is sent.
- **Local access only:** the server listens on `127.0.0.1`, so other computers on the network cannot reach it, and it refuses requests from other websites.

See [`docs/openspec-compat.md`](docs/openspec-compat.md) for the supported OpenSpec versions and file conventions.

## How it is built

Stargaze is planned and built with OpenSpec itself: a spec-driven tool developed with spec-driven development.

The idea of a live progress dashboard comes from [spec-workflow-mcp](https://github.com/Pimzino/spec-workflow-mcp) by Pimzino. Stargaze is written from scratch: it does not copy its code, and it is not affiliated with that project or with OpenSpec.

## Contributing

Issues and suggestions are very much welcome.

## License

Not yet defined.
