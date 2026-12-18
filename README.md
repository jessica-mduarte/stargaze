# Stargaze ✨

> Watch your OpenSpec plans come to life.

Stargaze is a little side project of mine: a live web dashboard for [OpenSpec](https://github.com/Fission-AI/OpenSpec) projects.

> **Heads up:** this is still early. The read-only dashboard works (progress overview, document viewer, live updates), with approvals, implementation logs and change groups, but the final look is still to come. You can peek at what's built in [`openspec/specs/`](openspec/specs/) and at what's next in [`openspec/changes/`](openspec/changes/).

## Why I'm building this

I'm pretty new to spec-driven development. I picked up OpenSpec recently and really enjoyed its workflow of planning and building as you go, with everything living as plain files in your repo.

At first, I was torn between [OpenSpec](https://github.com/Fission-AI/OpenSpec) and [spec-workflow-mcp](https://github.com/Pimzino/spec-workflow-mcp) by Pimzino. Pimzino's dashboard really caught my attention: seeing your specs, tasks, approvals and implementation logs update live in a browser makes the whole process much easier to follow. Full credit to that project for the idea; Stargaze wouldn't exist without it.

After thinking it over, I went with OpenSpec, since its workflow better fit my needs at the time. Still, I didn't want to give up the progress dashboard, and so Stargaze was born. It started as a personal project, but I plan to use it in my day-to-day work too, so I want it to be genuinely practical and not just a toy.

## What Stargaze cares about

Stargaze is being built around the following rules:

1. **It should be stupidly easy to set up.** One command inside your project and you're looking at your dashboard. No config files, no MCP server to register, no converting your project to a new format.
2. **It shouldn't burn AI tokens.** The dashboard reads your files directly and updates itself. Your AI agent shouldn't have to stop and report progress just so a page can show it.
3. **The workflow should stay simple, but bend when needed.** It should work with projects that already use OpenSpec, and respect the flexibility the framework offers.

## What Stargaze does

- **Progress overview:** every change, its planning status, and task progress bars, updating live while your agent works.
- **Document viewer:** proposals, designs, tasks and specs as nice readable pages.
- **Approvals:** review a plan in the browser, leave comments, approve it or ask for changes. Your agent waits for your answer with one short command.
- **Implementation logs:** a record of what changed for each task, built automatically from git when a task gets checked off.
- **Change groups:** put related changes together (a release, a milestone) and see how far along the whole thing is and which change comes next.
- **Getting started:** run Stargaze in a folder without OpenSpec and set it up from the dashboard, then describe the product and its features; your agent writes the project's steering and its first change. A short guide walks through the OpenSpec cycle.
- **Actions:** start a change, ask a question, revise, implement or verify from the dashboard; the requests go to your own Claude Code session. Archive a change with one click, with no agent and no tokens.

The plan is that using it will look like this:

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

Stargaze looks for an `openspec/` folder in that folder or one of its parents, prints the dashboard's address (`http://127.0.0.1:4747/` unless that port is busy) and opens it in your browser. If there is none, the dashboard opens a setup page for the folder instead (see [Starting a project](#starting-a-project)); your home folder and drive roots are never set up. Press Ctrl+C to stop it. Running it again in the same project while it is open just opens the running dashboard.

> The look is a plain placeholder theme until the visual design lands.

### Options

| Option          | What it does                                              |
| --------------- | --------------------------------------------------------- |
| `[path]`        | Project folder to open (default: the current folder)      |
| `--port <n>`    | Use exactly this port; stops with an error if it is taken |
| `--no-open`     | Print the address without opening a browser               |
| `-h, --help`    | Show the help                                             |
| `-v, --version` | Show the version                                          |

### Approvals

Review a plan in the dashboard before your agent builds it: comment on specific lines,
then approve it or ask for changes. The agent waits for your answer with one command:

```bash
stargaze approval wait <change> --timeout 90s   # 0 approved, 2 still waiting, 3 changes requested
stargaze approval status <change>               # one line, returns at once
```

To have agents do this on their own, run `stargaze init` once in your project. It shows
a one-line instruction and, after you confirm, adds it to `openspec/config.yaml`, where
OpenSpec passes it to agents when they implement. Approvals are optional; nothing is
written until you or an agent use them. [`docs/approvals.md`](docs/approvals.md) has the
whole workflow and the exit codes.

### Implementation logs

Leave the dashboard open while your agent implements a change. Each time a task gets
checked off, Stargaze records which files changed for it and by how many lines, using git
without touching your commits, branches or staged files. Open a change and click
**Implementation log** for its timeline, or search every log from **Logs** in the top bar
(for example by file name). An agent can add a note to a task with
`stargaze log <change> <task> "<note>"`, but it never has to.
[`docs/logs.md`](docs/logs.md) explains what is recorded and how.

### Change groups

When one piece of work needs several OpenSpec changes, list them in
`openspec/.stargaze/groups.yaml`:

```yaml
groups:
  - id: v1
    title: First release
    changes:
      - add-login
      - add-profile
      - add-search
```

The home page then shows each group with how many of its changes are done, its combined
task progress, and the change to work on next. Groups keep counting changes after they
are archived, and can list changes that don't exist yet. You (or your agent) write the
file; Stargaze only reads it. [`docs/groups.md`](docs/groups.md) has the details.

### Starting a project

Stargaze is for developers who already know how they want to build, and it nudges you toward the habits that make OpenSpec pay off.

- **Setup:** in a folder without OpenSpec, the dashboard shows the folder's full path and, after you confirm, runs your own `openspec init --tools claude --scope project`. That creates `openspec/` and the OpenSpec skills in `.claude/skills/` and `.agents/skills/`.
- **Steering:** while `openspec/config.yaml` has no project context, the home page offers **Set up the project's steering**. You describe the product and its features (required) and, if you like, the stack, architecture, patterns, constraints, testing and the language of the artifacts. The answers go to your agent as one request. It writes the context with constraints only, keeps the feature list out of it (the context is sent with every artifact), and proposes the first change with the features as its specs. When you leave stack or architecture empty, it suggests them in that change's design for you to approve.
- **Guide:** a five-step guide (steering, propose, review, apply, archive) opens on your first visit. **Don't show again** hides it for good, and **Guide** in the top bar brings it back. It is remembered in your browser only.
- **New change** asks for the problem and the scope, plus what is out of scope and the constraints if you have them, so every proposal starts from the same shape.

### Keeping the project healthy

These cost no tokens until you press a fix button, which sends a normal request to your agent.

- **Project health** on the home page lists practice problems Stargaze can see in the files: no steering, a project context over 2,000 characters (it is sent with every artifact), specs whose purpose is still "TBD", a task list with no checkboxes, changes unchanged for 14 days, and two active changes that modify, remove or rename the same requirement. Each one says why it matters and has one fix. The list is hidden when there is nothing to fix.
- **Validate** runs your own `openspec validate --all --strict` when you press it, and lists each failing change or spec with its issues and an **Ask the agent to fix it** button.
- **Next:** every active change shows its next step in the cycle (finish the plan, review it, revise it with the review comments, implement, or verify and archive) with the button that does it, on its page and in its home row. It is a suggestion: every action stays available.
- **Split hint:** a change with a Large spec impact or more than 25 tasks suggests splitting it, with a button that asks the agent how.
- **After an archive**, the archived change's page asks whether the change settled a decision future work must follow. **Yes** asks the agent to add it to the steering; **No** sends nothing.

### Asking the agent and archiving

Click **Start session** and Stargaze runs your own Claude Code for the project, inside the
dashboard: you chat, see each step, and **Allow** or **Deny** what the agent wants to do,
without a terminal. It starts only when you click, stops when you ask, after an idle hour,
or with the dashboard, and costs the same tokens as typing in a terminal.

If you prefer your own terminal, connect the Claude Code session you already have open by
typing this in it:

```text
! npx openspec-stargaze connect
```

The `!` runs the command in your session's shell without the model, so it costs nothing.
From then on, **New change** and **Ask** on the home page, and **Revise**, **Implement**,
**Verify** and **Other** on a change page, arrive in that session as if you had typed
them (a running dashboard session comes first). The agent's answer appears in its
terminal, and its work shows on the dashboard.
Requests sent while no session is connected wait in a queue and are delivered when you
connect. A new `connect` replaces the previous session; `stargaze disconnect` stops it.

**Archive** on a change page runs `openspec archive <change> --yes` for you after a
confirmation, so it uses no tokens. If the OpenSpec CLI refuses (for example, a spec does
not merge), you see its message and can hand the archive to the agent instead.

Agents that cannot receive messages (other agents, or Claude Code before 2.1.234 on
Windows) can serve the queue with `stargaze request wait`. [`docs/actions.md`](docs/actions.md)
has the details and what each request costs in tokens.

### What it touches

- **Your project: only its own records, next to your changes.** Stargaze never changes your plan files, specs or code, and never commits, stages or stashes anything. It writes small files in each change's `.stargaze/` folder: implementation logs (`log.jsonl`) while the dashboard runs, and review files (`reviews/`) if you use approvals. Requests you send to the agent are kept in `openspec/.stargaze/requests/` (you may want to add that folder to `.gitignore`). `stargaze init` adds one line to `openspec/config.yaml` after you confirm. **Archive** changes your plan and specs only through the OpenSpec CLI, after you confirm. **Setup** creates OpenSpec's files only through `openspec init`, after you confirm. If you use change groups, Stargaze only reads `openspec/.stargaze/groups.yaml`.
- **Your git folder:** measuring what changed for a task leaves unreferenced objects in `.git/objects`, which git's normal cleanup removes. Without git, logs are kept without file statistics.
- **Programs it runs:** the OpenSpec CLI when you set up a folder, validate or archive, and your own Claude Code while a dashboard session runs. Both run only after you click.
- **Outside your project:** `stargaze connect` keeps the connected session's address in `~/.stargaze/connections/`, readable only by you; one small file in your system's temp folder (`stargaze/<id>.json`) that remembers the running dashboard, removed when you stop it, and a short-lived copy of git's index there while a log entry is measured.

### Privacy

- **No network calls.** Stargaze makes no requests to the internet: no telemetry, no update checks. The only requests it makes go to itself on `127.0.0.1`, to see whether a dashboard is already running, and to your own Claude Code session through its local inbox, when you send it a request.
- **Your machine only.** The server listens on `127.0.0.1`, so other computers on your network can't reach it. It also refuses requests from other websites.

See [`docs/openspec-compat.md`](docs/openspec-compat.md) for which OpenSpec versions and file conventions Stargaze supports.

## How this is being made

I'm planning and building Stargaze with OpenSpec itself. So it's a spec-driven tool built with spec-driven development.

To be clear about the relationship: Stargaze is inspired by spec-workflow-mcp but written from scratch. It doesn't copy its code, and it isn't affiliated with that project or with OpenSpec.

## Want to follow along?

Feel free to star the repo, open an issue with ideas, or just watch it grow. Feedback from fellow beginners is especially welcome!

## License

Still deciding. I'll add one soon.
