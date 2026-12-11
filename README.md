# Stargaze ✨

> Watch your OpenSpec plans come to life.

Stargaze is a little side project of mine: a live web dashboard for [OpenSpec](https://github.com/Fission-AI/OpenSpec) projects.

> **Heads up:** nothing works yet. I'm still in the planning phase, and you can peek at the plan in [`openspec/changes/add-stargaze-dashboard/`](openspec/changes/add-stargaze-dashboard/).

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

The plan is that using it will look like this:

```bash
# inside any OpenSpec project
npx stargaze
```

## How this is being made

I'm planning and building Stargaze with OpenSpec itself. So yes, it's a spec-driven tool built with spec-driven development.

To be clear about the relationship: Stargaze is inspired by spec-workflow-mcp but written from scratch. It doesn't copy its code, and it isn't affiliated with that project or with OpenSpec.

## Want to follow along?

Feel free to star the repo, open an issue with ideas, or just watch it grow. Feedback from fellow beginners is especially welcome!

## License

Still deciding. I'll add one soon.
