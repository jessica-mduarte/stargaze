# Proposal

## Why

Real work rarely fits in one OpenSpec change. Stargaze itself is planned as five related changes that only make sense together, but OpenSpec has no notion of a group of changes: each one shows its own progress, and there is no place to see "how far along is v1?" or which change comes next. Once a change is archived it disappears from the active list, so the overall picture is lost entirely. A light grouping layer lets the dashboard show a milestone or roadmap across changes, including ones that are archived or not created yet.

## What Changes

- **Optional groups file:** `openspec/.stargaze/groups.yaml` lists groups, each with an id, a title, an optional description, and an ordered list of change names. Without the file, nothing changes.
- **Member resolution:** each listed name is matched to an active change, else to an archived change, else shown as *planned* (not created yet), so a group works as a roadmap.
- **Group progress:** changes done (complete or archived) out of the total, combined task progress, and the current change (the first member in order that is not done).
- **Dashboard views:** a groups section on the home page, a group page with its members in order, and group tags on change rows and change pages.
- Live updates when the groups file changes; a broken file shows a warning instead of stopping the dashboard.

## Capabilities

### New Capabilities
- `change-groups`: Defining groups of changes in an optional file, resolving their members across active, archived, and planned changes, computing group progress, and showing groups in the dashboard.

### Modified Capabilities
<!-- None: change rows and change pages keep their requirements; group tags are owned by change-groups. -->

## Impact

- Depends on `add-stargaze-dashboard` (reader, watcher, server, home and change pages) being implemented first. Independent of `add-artifact-approvals` and `add-implementation-logs`; `add-visual-design` restyles its screens afterwards.
- New code in `src/core/` (groups file reader), `src/server/` (group endpoints), and `web/` (groups section, group page, tags).
- Stargaze only reads the groups file; users or agents write it.
- **Lightweight impact:** none. No new dependencies (YAML is already parsed for OpenSpec config), no background work, and one extra small file read per update.
