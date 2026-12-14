# Test fixtures

Small OpenSpec projects used by the tests. Each folder is a project root that contains an `openspec/` folder.

| Fixture | What it covers |
|---|---|
| `empty/` | An OpenSpec root with no changes and no specs |
| `store/` | `config.yaml` declares `store: team-plans`; one local change |
| `broken-config/` | `config.yaml` is not valid YAML |
| `groups/` | `.stargaze/groups.yaml` with two groups: `v1` (archived `add-signup` 10/10, active `add-login` 2/8, planned `add-search`; `add-signup` is archived twice, the later one wins) and `accounts` (`add-login`, complete `add-profile`); an unknown key |
| `groups-broken/` | `.stargaze/groups.yaml` is not valid YAML |
| `groups-invalid/` | `.stargaze/groups.yaml` with one valid group, a duplicate id, a missing title, a missing id, and non-string change names |
| `sample/` | Every artifact stage, task-line edge cases, `skip_specs`, a project schema (`lean`), an unknown schema, broken `.openspec.yaml`, archived changes with and without a date prefix, and a nested capability spec |

Changes in `sample/openspec/changes/`:

| Change | Case |
|---|---|
| `add-proposal-only` | Proposal only: specs and design ready, tasks blocked |
| `add-search` | Proposal + delta spec (2 ADDED, 1 REMOVED): tasks blocked by design |
| `add-export` | All artifacts, no task done: state `ready` |
| `add-login` | In progress; MODIFIED and RENAMED deltas; every task-line edge case |
| `add-profile` | Every task done: state `complete` |
| `no-metadata` | No `.openspec.yaml`: schema comes from `config.yaml` |
| `refactor-internals` | `skip_specs: true` |
| `lean-change` | Project-local schema `lean` (proposal → tasks) |
| `unknown-schema` | Schema that exists nowhere; extra markdown stays viewable |
| `broken-metadata` | `.openspec.yaml` is not valid YAML |
| `archive/2026-11-02-add-signup` | Archived with a date prefix |
| `archive/old-experiment` | Archived without a date prefix |

Expected task counts follow OpenSpec 2.3.x (`src/utils/task-progress.ts`): `add-login` has 11 tasks, 4 done (`[x]`, `[X]`, `[ x ]`, `2)` with `[x]`); the two link bullets are not tasks.
