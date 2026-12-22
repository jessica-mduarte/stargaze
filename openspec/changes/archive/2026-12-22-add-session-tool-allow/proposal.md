# Proposal

## Why

In a dashboard session, Claude Code asks for permission on every shell command. Its own suggestions often cover only one path or command (for example, a `Read` rule for one folder), so a user who trusts the agent with PowerShell or Bash for this session still has to click Allow on every command. In the terminal they can choose to stop being asked; the dashboard should offer the same.

## What Changes

- On a Claude Code permission prompt, the dashboard adds one choice: **"Allow, and always allow <tool> for this session"**, for example PowerShell or Bash.
  - Choosing it allows this call and tells the agent to allow that tool until the session ends. Nothing is saved to a settings file.
  - It is added only when the agent's own suggestions do not already offer the same rule.
  - It is not added to agent questions or to the plan-exit prompt.
- Codex already offers a for-session choice, and ACP agents offer their own allow-always option. Both stay as they are.
- Stargaze still never answers a prompt by itself: the user picks the choice, and the agent then stops asking.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agent-session`: the permission choices gain "allow this tool for the session" for Claude Code prompts.

## Impact

- **Code:** `src/stargaze/drivers/claude.ts` (an extra suggestion on `can_use_tool` prompts) and its tests. The prompt card in `web/src/components/session.tsx` already renders each suggestion as its own button, so the page needs no change.
- **Depends on:** nothing new. Planned to be applied right after `add-workflow-phases`. Later, `add-phase-permissions` will add its own automatic allow rules per phase; this choice stays the user's manual shortcut.
- **Lightweightness:** nothing is affected: no dependency, asset or background work.
