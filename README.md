<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
    <img alt="" src="docs/images/logo-light.svg" height="30">
  </picture>
  Stargaze
</h1>

A live web dashboard for [OpenSpec](https://github.com/Fission-AI/OpenSpec) projects: follow every change, review plans and drive your coding agent from the browser.

<p>
  <img width="49%" alt="The Stargaze home page in dark mode: groups with their progress, and the changes with their phase, task count and spec impact beside the latest agent actions" src="docs/images/home-dark.png">
  <img width="49%" alt="The same home page in light mode" src="docs/images/home-light.png">
</p>

- **No setup:** one command in an OpenSpec project; no config files, no MCP server.
- **No extra tokens:** the dashboard reads the project files directly.
- **Works with existing projects** and the OpenSpec workflow as it is.

> **Status:** under active development and not on npm yet.

## Features

- **Progress:** every change with its plan status and task progress, updated live.
- **Documents:** proposals, designs, tasks and specs as readable pages.
- **Approvals:** comment on lines, approve or request changes; the agent waits for your decision. [Guide](docs/approvals.md)
- **Implementation logs:** the files each task changed, recorded from git. [Guide](docs/logs.md)
- **Change groups:** a release or milestone with its combined progress. [Guide](docs/groups.md)
- **Agent actions:** propose, revise, implement and verify through Claude Code, Cursor, OpenCode or Codex, already installed on your machine. [Guide](docs/actions.md)
- **Agent lanes:** several agents at a time, each with its own model and conversation; only one writes code at a time. [Guide](docs/actions.md#lanes-more-than-one-agent-at-a-time)
- **Models by type of work:** one model writes the specs, another the code; or choose one per request. [Guide](docs/actions.md#choosing-a-model-for-each-type-of-work)
- **Task delegation:** give sections or single tasks of a change to different lanes. [Guide](docs/actions.md#choosing-who-implements-what)
- **Design handoff:** when an implementation pauses on a decision, discuss it with the model that writes the specs, update the plan and continue. [Guide](docs/actions.md#when-the-coding-model-meets-a-design-decision)
- **Work order:** order the changes and declare what each depends on; a change cannot be implemented before its dependencies are archived. [Guide](docs/guidance.md#work-order)
- **Guidance:** project setup, onboarding, health checks and strict validation. [Guide](docs/guidance.md)

## Quick start

You need Node.js 22 or newer. Install the latest release, then run `stargaze` inside any OpenSpec project:

```bash
npm install -g https://github.com/jessica-mduarte/stargaze/releases/download/v1.1.0/openspec-stargaze-1.1.0.tgz
stargaze
```

Agent lanes, models by type of work, task delegation, design handoff and work order are newer than v1.1.0. To use them before the next release, install from a clone (`npm link` puts the `stargaze` command on your PATH):

```bash
git clone https://github.com/jessica-mduarte/stargaze.git
cd stargaze && npm install && npm run build && npm link
```

The dashboard opens at `http://127.0.0.1:4747/`. Run it with `--help` for the options.

## Privacy

Stargaze runs only on your machine: no telemetry, no requests to other hosts, and it never commits or changes your plans or code. Its own files live in `.stargaze/` folders. Details in [`docs/privacy.md`](docs/privacy.md).

## Credits

Built with OpenSpec itself. The idea of a live progress dashboard comes from [spec-workflow-mcp](https://github.com/Pimzino/spec-workflow-mcp) by Pimzino; Stargaze is written from scratch and is not affiliated with that project or with OpenSpec.

Issues and suggestions are welcome. License: not yet defined.
