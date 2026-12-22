# Starting a project and keeping it healthy

How Stargaze helps set up a project and keep its OpenSpec practice sound. Every agent
request described here is a normal request: see [`actions.md`](actions.md) for how
requests reach the agent and what they cost.

## Starting a project

Stargaze is for developers who already know how they want to build, and it guides them toward effective OpenSpec practice.

- **Setup:** in a folder without OpenSpec, the dashboard shows the folder's full path and the agent choice, and, after you confirm, runs your own `openspec init --tools <agent> --scope project` for the chosen agent (`claude`, `cursor`, `opencode` or `codex`). That creates `openspec/` and the OpenSpec skills: in `.claude/skills/` and `.agents/skills/` for Claude Code, and in `.agents/skills/` for the others.
- **Steering:** while `openspec/config.yaml` has no project context, the home page offers **Set up the project's steering**. You describe the product and its features (required) and, optionally, the stack, architecture, patterns, constraints, testing and the language of the artifacts. The answers go to your agent as one request. It writes the context with constraints only, keeps the feature list out of it (the context is sent with every artifact), and proposes the first change: the one you described, if you did, otherwise one with the features as its specs. When you leave stack or architecture empty, it suggests them in that change's design for you to approve.
- **Set up step by step:** in an empty project (no steering, no spec and no change yet, active or archived), the guide's first step and the home page also offer a guided setup: a dialog in four steps (product and features, technical choices, the first change, then a summary you can edit before sending). Every field shows an example from a made-up bakery project, so you can see how much to write. Only product and features are required; the first change is optional, and when you describe it, the agent proposes that change instead of one drawn from the features. The page with every question at once stays available, and both keep the same unsent draft.
- **Guide:** a five-step guide (steering, propose, review, apply, archive) opens on your first visit. **Don't show again** hides it for good, and **Guide** in the top bar brings it back. It is remembered in your browser only.
- **New change** opens a popup that asks for the problem and the scope, plus what is out of scope and the constraints if you have them, so every proposal starts from the same shape. Closing it keeps what you typed in that browser tab until you send it.

## Keeping the project healthy

These cost no tokens until you press a fix button, which sends a normal request to your agent.

- **Project health** on the home page lists practice problems Stargaze can see in the files: no steering, a project context over 2,000 characters (it is sent with every artifact), specs whose purpose is still "TBD", a task list with no checkboxes, changes unchanged for 14 days, and two active changes that modify, remove or rename the same requirement. Each one says why it matters and has one fix. The list is hidden when there is nothing to fix.
- **Validate** runs your own `openspec validate --all --strict` when you press it, and lists each failing change or spec with its issues and an **Ask the agent to fix it** button.
- **Next:** every active change shows its next step in the cycle (finish the plan, review it, revise it with the review comments, implement, or verify and archive) with the button that does it, on its page. It is a suggestion: every action stays available.
- **Split hint:** a change with a Large spec impact or more than 25 tasks suggests splitting it, with a button that asks the agent how.
- **After an archive**, the archived change's page asks whether the change settled a decision future work must follow. **Yes** asks the agent to add it to the steering; **No** sends nothing.

## Phases and gates

Every active change is in one phase, worked out from its files and its review each time the
project is read. Nothing is stored, so the phase follows what an agent or you change.

| Phase            | When                                                                          |
| ---------------- | ----------------------------------------------------------------------------- |
| Planning         | Not every planning artifact is written, or changes were requested before work |
| In review        | The plan is written and waits for your review                                 |
| Approved         | The whole change is approved and no task is done                              |
| Applying         | At least one task is done or in progress, whatever the review says            |
| Ready to archive | Every task is done                                                            |

The **Changes** window on the home page lists changes in this order. Each row shows the phase,
the task count and the impact on the specs, and says when the change's files have problems.
Click a row to open the change's page, which shows a track with every phase named and has the
next step as the primary button of the Actions bar.

Two gates steer you toward review before implementing and finished work before archiving:

- **Implement** waits for an approved plan.
- **Archive** waits for every task done and an approved plan.

A gated button stays clickable. When its gate is closed, a notice says what is missing, links
to the place that fixes it, and offers **Continue anyway** with an optional reason. Each skip
is recorded in the change's .stargaze/gates/ folder, and the change's page shows a **Gate
skipped** mark. The server enforces both gates for the dashboard and its API; an agent working in a
terminal is not stopped.

## The Project page

**Project** in the sidebar holds settings shared with your team. Its **Gates** section has one
switch for each gate. They are saved in openspec/.stargaze/gates.yaml, which you can also edit by hand:

`yaml
implement: true
archive: false
`

A missing file or key means the gate is on. A file that cannot be read leaves both gates on and
the page names it in a warning. A gate that is off never shows a notice, never refuses and
records no skip.

## Work order

The Project page's **Work order** section lists the active changes in the order you want to work
on them. Move a change with its arrows. A change you have not placed yet comes after the ones you
have. The order is yours to follow: it starts nothing by itself and does not change the order of
[groups](groups.md).

Under each change, **Add dependency** declares a change that must be archived first. Type to search
the changes, active ones first, then choose one with the mouse or with the arrow keys and Enter.
Each dependency shows its state:

- **not archived**: Implement waits for it, even when all its tasks are done.
- **archived**: nothing left to wait for.
- **unknown**: no change has that name, for example after a rename. Implement waits until you
  remove it.

Unlike the two gates above, this one has no switch and no **Continue anyway**: to go ahead,
remove the dependency. Both lists are saved in openspec/.stargaze/priorities.yaml, which you can
also edit by hand:

```yaml
order: [add-login, add-search]
dependsOn:
  add-search: [add-login]
```

Without the file nothing is held back. While the file cannot be read, every Implement request is
refused with the reason, because what each change depends on is unknown.
