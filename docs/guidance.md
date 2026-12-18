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
- **New change** asks for the problem and the scope, plus what is out of scope and the constraints if you have them, so every proposal starts from the same shape.

## Keeping the project healthy

These cost no tokens until you press a fix button, which sends a normal request to your agent.

- **Project health** on the home page lists practice problems Stargaze can see in the files: no steering, a project context over 2,000 characters (it is sent with every artifact), specs whose purpose is still "TBD", a task list with no checkboxes, changes unchanged for 14 days, and two active changes that modify, remove or rename the same requirement. Each one says why it matters and has one fix. The list is hidden when there is nothing to fix.
- **Validate** runs your own `openspec validate --all --strict` when you press it, and lists each failing change or spec with its issues and an **Ask the agent to fix it** button.
- **Next:** every active change shows its next step in the cycle (finish the plan, review it, revise it with the review comments, implement, or verify and archive) with the button that does it, on its page and in its home row. It is a suggestion: every action stays available.
- **Split hint:** a change with a Large spec impact or more than 25 tasks suggests splitting it, with a button that asks the agent how.
- **After an archive**, the archived change's page asks whether the change settled a decision future work must follow. **Yes** asks the agent to add it to the steering; **No** sends nothing.
