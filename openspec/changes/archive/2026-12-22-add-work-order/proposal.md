## Why

Queued requests run in the order they arrived, and the backlog of changes has no order the dashboard can show or change. Several requests can wait at once, and the user needs to move the one that matters most. The backlog order also lives only in `harness-plan.md`, so nothing stops a change from being implemented before the changes it depends on are archived, which the plan says must not happen.

## What Changes

- **Queue order:** the user can move a queued request up or down, or to the top. A request that has started cannot be moved.
- **Backlog order:** the user can reorder the active changes in a list. The order is saved with each change's declared dependencies.
- **Declared dependencies:** each change can list the changes it depends on. This is saved in `openspec/.stargaze/priorities.yaml`, which Stargaze already owns, and not in the OpenSpec change files.
- **Dependency gate:** an implement request for a change whose dependencies are not archived is refused, with the missing dependencies named. Requests that plan (revise, explore, validate) are allowed and show a warning instead.
- **No override for dependencies:** the dependency gate has no "Continue anyway". To proceed, the user edits the declared dependencies, so the exception is visible in the file.

## Capabilities

### New Capabilities

- `work-order`: the priority list of active changes, the declared dependencies, the dependency gate, and the order of queued requests.

### Modified Capabilities

- `agent-requests`: queued requests are delivered in their order, and oldest first only among requests with the same order.

## Impact

- Server: `src/stargaze/requests.ts` (an `order` field), `src/stargaze/dispatch.ts` (ordering), and the gate check that runs before an implement request is created.
- Files: `openspec/.stargaze/priorities.yaml`, written only through the dashboard. Stargaze writes no change files.
- Web: the change list and the request list gain move controls, and the gate notice gains the dependency text.
- Scope: this does not change the order of groups. The `change-groups` spec still says group order is shown and not enforced; the dependency gate applies only to the work order.
- No new runtime dependency.
- Depends on `hold-queued-requests`, because until then a running session takes every request at once and nothing is left to reorder. It does not need `add-agent-lanes`; whichever is applied second keeps both rules, so lanes check the queue in the user's order.
