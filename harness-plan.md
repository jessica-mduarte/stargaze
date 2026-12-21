# Plan: Stargaze as a workflow harness

Status: draft for discussion, 2026-12-21. Nothing here is approved. Each step becomes its own OpenSpec change, proposed and reviewed in the usual way.

## What "harness" means here

Stargaze becomes the **outer loop** of OpenSpec work: it decides which phase a change is in, what the agent may do in that phase, when to stop and check, and what goes into each request. The **inner loop** (model calls, tools, edits, context compaction) stays in the user's own agent: Claude Code, Cursor, OpenCode or Codex, already installed and logged in.

Out of scope, on purpose: calling a model API, API keys, our own tools or sandbox, MCP hosting, compaction. Those would break principle 1 (simple setup), the agent choice, and the use of the user's own subscription.

The rules in `openspec/config.yaml` still hold: Stargaze never writes plan content or code, writes only in `.stargaze/` folders, starts agents only on request, and adds no dependency or background work without approval.

## What we already have

| Building block                             | Where                                                                                           | Used for                               |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------- |
| Session drivers that own the agent process | `src/stargaze/drivers/` (stream-json, ACP, Codex app-server)                                    | sending each step, ending turns        |
| Permission prompts routed to the dashboard | `drivers/claude.ts` `can_use_tool`, `acp.ts` `session/request_permission`, `codex.ts` approvals | phase policy                           |
| Permission mode tracking                   | `session.ts` `permissionMode`                                                                   | detecting when the policy cannot apply |
| Request queue, one message per turn        | `dispatch.ts`, `requests.ts`                                                                    | stepwise apply                         |
| Approvals                                  | `reviews.ts`, `stargaze approval`                                                               | the review gate                        |
| Git checkpoints without touching git state | `git-checkpoint.ts`                                                                             | diff per step, scope check             |
| Validation, archive via the CLI            | `server/validate.ts`, `server/archive.ts`                                                       | verify and archive gates               |
| Next step per change, health checks        | practice-guidance spec                                                                          | phase display                          |

Most of the harness reuses these parts. The new work is mostly the policy around them, not new machinery.

## The changes

Proposed as a `v2` group in `openspec/.stargaze/groups.yaml`, applied in this order.

### 1. `add-workflow-phases`: phases and gates (0 tokens)

- Each change gets a phase **derived from its files**, not stored: exploring → proposed → in review → approved → applying → verifying → ready to archive. The inputs already exist (artifacts present, approval state, task progress, last validation).
- Gates on dashboard actions: **Implement** waits for an approved plan, and **Archive** waits for all tasks done and a passed verify (change 2).
- Every gate can be skipped with an explicit "Continue anyway", recorded in the change's `.stargaze/` folder. This keeps OpenSpec's flexibility (principle 3) and still steers toward good practice.
- Pure deterministic code: no agent, no tokens.

### 2. `add-verify-checks`: project checks Stargaze runs itself (0 tokens)

- Optional `openspec/.stargaze/checks.yaml` listing commands (test, lint, typecheck). The dashboard suggests them from `package.json` scripts, and the user confirms before the file is written.
- **Verify** runs the checks plus `openspec validate --strict` as child processes, on request only.
- On failure: **Send to the agent** sends only the failing command and the last N lines of output, not the full log.
- Verify results feed the archive gate from change 1.

### 3. `add-phase-permissions`: what the agent may touch in each phase

- Every request already names its change. The session adds the phase, and permission prompts are checked against a policy before the user sees them:
  - exploring, proposing, revising: writes only inside `openspec/changes/<id>/`. Other writes are denied automatically, with a short message telling the agent why.
  - applying: code writes allowed per the user's choices. Plan files other than `tasks.md` are flagged.
  - Shell commands always reach the user as they do now.
- The policy also **auto-allows** what it permits (for example, edits inside the change folder while proposing). The goal is fewer prompts, not more.
- A turn can bypass the prompts, through the shell or a permissive mode. To catch that, a git checkpoint is taken before and after each turn, and any file changed outside the phase's scope is shown as a warning on the turn.
- When the agent runs in a mode that skips prompts (`bypassPermissions`, or the agent's own approval settings for Codex), the dashboard says that the phase policy is only checked after the turn. We already track the mode.

### 4. `add-stepwise-apply`: one step, then a checkpoint

- **Implement** sends one step at a time. The step size is chosen per change: a task, a section of `tasks.md`, or the whole change, which is today's behaviour.
- When the turn ends: checkpoint diff, then the checks from change 2, then a card with files changed, check results, and **Continue / Revise / Stop**.
- Optional auto-continue while checks pass. It stops at the first failure or scope warning.
- Implementation logs (already per task) link to each step's card.
- Token note: more turns can mean more tokens than "apply everything" in one go. Default to section-sized steps, and measure (see change 5) before choosing the default.

### 5. `add-change-sessions`: clean context per change and phase

- One agent conversation per change, resumed when the user returns to that change. All four protocols can resume a conversation: `--resume` for Claude Code, `session/load` for ACP, thread resume for Codex.
- Optional fresh conversation at phase boundaries (plan → apply). The plan is in files, so carrying the planning chat into implementation only adds tokens.
- Each request names exactly the files the agent needs for that phase, so the agent doesn't have to explore to find them.
- Token use per turn is recorded in the change's `.stargaze/` folder, not shown in the panel (see the open decisions). This makes the token claims measurable.

### 6. `add-parallel-changes` (optional, needs a separate decision)

- Work on several changes at once, each in its own git worktree with its own session.
- This conflicts with "never touches branches": worktrees create refs and folders outside `.stargaze/`. Do this only if the user explicitly accepts that, perhaps as an opt-in command the user runs.

## How we'll know it works

Measured on a reference change in this repo, run once in a terminal and once through the harness:

- **Tokens per finished change:** no more than the terminal run. The goal is fewer, from changes 4 and 5.
- **Permission prompts per change:** fewer than today, thanks to the auto-allow in change 3.
- **Gate escapes:** archives without a passed verify, and writes outside scope during planning. These should be zero unless the user chose "Continue anyway".

## Risks

- **Protocol drift:** the Claude Code control protocol, ACP and Codex app-server all change. The policy lives above the drivers, so one driver can break without breaking the rest.
- **Bypasses:** shell commands can write anywhere. The post-turn checkpoint (change 3) catches this after the fact, but cannot prevent it.
- **Size:** web JS is at 56.0 of 57 KB. Changes 1–4 add UI (phase badges, checkpoint cards), so a new budget figure is needed.
- **Too much ceremony:** experienced developers will drop a tool that gets in their way. Every gate can be skipped, and auto-continue keeps the fast path fast.

## Open decisions for us

1. **When:** after `add-visual-design` (v1 ships first, then this as v2), or before it, so the new screens are designed together?
2. **Gates:** on by default with "Continue anyway", or off by default and turned on per project?
3. **Checks file:** is `openspec/.stargaze/checks.yaml` acceptable, or should the checks live only in the browser like the agent choice?
4. **Token records:** "no cost in the panel" stays. Is recording usage per turn in `.stargaze/` fine, and if so, should it be visible anywhere, for example on the logs page?
5. **Change 6:** drop it, keep it as opt-in, or decide later?
6. **`config.yaml` context:** once approved, update the v1 order line and add the v2 order, so agents see the plan.
