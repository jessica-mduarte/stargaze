# Design

## Context

- Builds on `add-stargaze-dashboard`: the reader already lists active and archived changes (with archive names parsed from `YYYY-MM-DD-<name>`), computes change state and per-section progress, and the watcher maps file events to SSE scopes through one table.
- OpenSpec has no concept of grouping changes. It once linked changes to "initiatives" inside stores, but that option is retired (`--initiative is no longer supported` in OpenSpec 2.3).
- OpenSpec ignores unknown top-level keys in a change's `.openspec.yaml` (`CHANGE_METADATA_KNOWN_KEYS` in `src/core/change-metadata/schema.ts`), so per-change keys are possible, but there is no place for data about a group itself.
- `.stargaze/` already means "owned by Stargaze" inside change folders (reviews, logs).

## Goals / Non-Goals

**Goals:**
- Zero cost when unused: no file means no groups and no change in behavior.
- A format simple enough to write by hand or to ask an agent to update.
- Groups that survive archiving and can name changes that do not exist yet.

**Non-Goals:**
- Creating or editing groups from the browser (the dashboard stays read-only for planning data).
- Enforcing order or dependencies between changes.
- Nested groups or dates and deadlines on groups.

## Decisions

### D1. Group file at `openspec/.stargaze/groups.yaml`
- **Format:**
  ```yaml
  groups:
    - id: v1
      title: Stargaze v1
      description: First public version   # optional
      changes:
        - add-stargaze-dashboard
        - add-artifact-approvals
  ```
- Lives next to the plans so it is versioned with them, and in a dotfolder so it is clearly Stargaze's, not OpenSpec's.
- **Alternative: a `group:` key in each change's `.openspec.yaml`.** OpenSpec would accept it (unknown keys are ignored) and membership would travel with the change, but there is no place for the group's title, description, or order, and planned changes that do not exist yet could not be listed.
- **Alternative: groups by name prefix.** No file needed, but forces naming conventions on users and gives no order or title.

### D2. Resolution and progress in `src/core/groups.ts`
- Pure function from (groups file, project model) to resolved groups: member lookup active → archived (latest archive date wins if several) → planned. A name that includes the date prefix (`2026-02-01-add-b`) picks that exact archive.
- Done = state `complete` or archived. Task totals sum members that have a tasks file; archived members use the counts from their archived `tasks.md`.
- Validation collects warnings (invalid YAML, missing id/title, duplicate id, non-string change names), each with the line it refers to, and keeps every valid group. A non-string change name is skipped; the rest of its group is kept.

### D3. Server and watcher
- **Endpoints:** `GET /api/groups` (all groups with progress) and `GET /api/groups/:id`. The project, change, and archived change (`/api/history/:id`) endpoints include `groups: [id]` for tag display.
- **Watcher scope:** a new row maps `.stargaze/groups.yaml` → `groups`; any `change:<name>` or `history` event also invalidates `groups`, since member progress depends on them.

### D4. UI
- **Home page:** a groups section above the active change list, one row per group with title, changes done, task progress bar, and current change.
- **Group page:** route `#/groups/:id`, members in file order with state badges (adding `planned` and `archived` states to the theme's semantic state tokens; the `planned` badge also has a dashed border) and links.
- **Tags:** small group tags on home rows and change pages, archived ones included.

## Risks / Trade-offs

- [A change is renamed or a name is mistyped in the file] → It shows as planned, which is visible on the group page; the docs say to check for unexpected planned members.
- [The same name is archived more than once] → The latest archive date is used, and older ones are ignored.
- [Hand-edited YAML is easy to break] → Warnings name the problem and line, and the rest of the dashboard keeps working.

## Migration Plan

No migration: projects without the file are unaffected. To stop using groups, delete `openspec/.stargaze/groups.yaml`.
