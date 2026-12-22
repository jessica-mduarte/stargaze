## Context

See proposal.md - Why. Today requests are delivered oldest first (`queuedRequests` in `src/stargaze/requests.ts`), and the active change list has no order. The dependency rule exists only as text in `harness-plan.md`. The implement gate already exists for plan approval (workflow-phases: "Gates on implement and archive"), and the server checks it in `passGate` (`src/server/gates.ts`).

## Goals / Non-Goals

**Goals**
- The user sets the order of queued requests and of active changes from the dashboard.
- Dependencies are declared once, and an implement request for a change is refused until they are archived.

**Non-Goals**
- Ordering groups (change-groups stays as it is).
- Automatic dependency detection from spec or code.
- Changing OpenSpec's own change files.

## Decisions

### D1. One file for order and dependencies
`openspec/.stargaze/priorities.yaml` holds the order of active changes and each change's declared dependencies:

```yaml
order: [add-agent-lanes, add-search]
dependsOn:
  add-agent-lanes: [add-session-tool-allow]
```

Alternative considered: a `depends_on` field in each change's `.openspec.yaml`. Rejected: that file belongs to the OpenSpec CLI, and Stargaze writes nothing there.

### D2. Queue order is an `order` field on each request
Each request file gets an `order` number, set to the request's id when it is created, and changed only by a move. The dispatcher sorts by `order`, then by id. A move rewrites only the moved file's `order`, so other requests keep their positions. The new number lies between those of its new neighbors, so it may be a fraction, and it stays below the next id, so a request created later still goes last.

### D3. The dependency gate reuses the gate pattern, with no override
The check sits next to `passGate`. It is a separate check from plan approval, with its own reason text, and it has no "Continue anyway". A planning request for the same change is allowed, and the response carries a `warnings` list. Alternative considered: an override with a recorded reason, as plan approval has. Rejected: the plan requires archiving dependencies first, and an override would make that rule optional.

### D4. Dependencies are satisfied by archive, not by task progress
A dependency is satisfied when the named change is in `openspec/changes/archive/`. Tasks done is not enough, because the plan requires archiving before dependents are applied.

### D5. Unknown names are shown, not refused
A dependency that matches no change is shown as unknown in the change, and it counts as not satisfied. An implement request is still refused, so a typo cannot unblock work.

### D6. A file that cannot be read holds implement
When `priorities.yaml` is not valid, the declared dependencies are unknown, so an implement request is refused and the refusal names the problem. Planning requests go ahead with the same text as a warning. The dashboard does not save over the file, because that would lose what it holds. Alternative considered: treat it as no dependencies. Rejected: a typo in the file would then unblock work, against D5.

### D7. The dependency check runs before plan approval
The order is: duplicate check, dependency check, plan approval. So a "Continue anyway" for plan approval is not recorded as a skip when a dependency refuses the request. The dependency check also applies when the implement gate is turned off.

### D8. Dependencies are chosen in a searchable popup
An "Add dependency" button on each row opens a popup with a search field and the changes in two groups, Active then Archived. Active ones come first because only those hold Implement back, and most names are archived. The user chose this over a search field always visible in every row, and over one A-Z list (2026-12-22). It is written by hand, so there is no new dependency.

## Risks / Trade-offs

- [Stale file after a rename] → A renamed change keeps the old name in `priorities.yaml`, and its dependents stay blocked. Mitigation: the unknown-name warning names the stale entry, so the user can fix it in the dashboard.
- [Order conflicts with lanes] → A moved request can be behind a request that waits for a path reservation. Mitigation: order is one input to the dispatcher, after the lane and scope rules from add-agent-lanes, so a move never breaks those rules.
- [Two dashboards reorder at once] → Last write wins. Mitigation: the save checks the file's version and asks the user to reload when it changed.

## Migration Plan

- Projects without `priorities.yaml` behave as today: no declared dependencies, so no gate applies, and changes list in their usual order.
- Existing request files without `order` are read as `order` equal to their id, so the current order is kept.
- Rollback: delete `priorities.yaml`, and the dependency gate and the order list go away.

## Open Questions

None that change the specs or the task breakdown.
