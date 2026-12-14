# Tasks

## 1. Groups reader

- [x] 1.1 Add group fixtures under `test/fixtures/` (no file; valid file with active, archived, and planned members; broken YAML; duplicate id and missing title) and verify they load in the existing fixture test
- [x] 1.2 Implement groups file loading and validation in `src/core/groups.ts` with warnings that keep valid groups; verify unit tests for each invalid case and for unknown keys being ignored
- [x] 1.3 Implement member resolution (active → archived by undated name, latest archive wins → planned), group progress, and current change; verify unit tests matching the spec scenarios
- [x] 1.4 Document the groups file format and member rules in `docs/groups.md`, and verify the documented example loads without warnings

## 2. Server and live updates

- [x] 2.1 Add `GET /api/groups` and `GET /api/groups/:id`, and include group ids in project and change responses; verify request tests
- [x] 2.2 Add the `groups` scope to the watcher table and invalidate it on member change and history events; verify integration tests that editing `groups.yaml` and archiving a member each emit a `groups` event

## 3. Group views

- [x] 3.1 Build the groups section on the home page (hidden when there are no groups, warning when the file is invalid); verify component tests for no file, valid groups, and a broken file
- [x] 3.2 Build the group page with members in order, state badges including `planned`, task progress, current section, and links; verify a component test with active, archived, and planned members
- [x] 3.3 Add group tags to home rows and change pages; verify a component test for a change in two groups

## 4. Integration checks

- [x] 4.1 Add `openspec/.stargaze/groups.yaml` to this repository with a `v1` group listing the five planned changes, run the dashboard, and verify the group shows the correct done count, task totals, and current change, and updates live when a task is checked

## Workflow follow-up

- Archive this change with `openspec archive add-change-groups` after review.
