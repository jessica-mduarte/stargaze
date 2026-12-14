# OpenSpec compatibility

Stargaze reads an OpenSpec project straight from its files. It does not run the
`openspec` CLI and never changes plan files or specs. (It writes review files and
implementation logs in `.stargaze/` folders and, through `stargaze init`, one line of
`openspec/config.yaml`; see [`approvals.md`](approvals.md) and [`logs.md`](logs.md).) This page lists the conventions it
understands and how closely it follows OpenSpec.

## Tested version

| OpenSpec | Status                                                      |
| -------- | ----------------------------------------------------------- |
| 2.3.x    | Tested. `test/parity.test.ts` compares against the real CLI |
| older    | Not tested                                                  |
| newer    | Expected to work while the file formats below stay the same |

The parity test runs `openspec list --json --all` and `openspec list --specs --json` on
the fixture projects in `test/fixtures/` and compares changes, task counts and
requirement counts. It runs only when `openspec` is on the `PATH`, so it is skipped in
CI. To run it locally: `npm test -- test/parity.test.ts`.

## Project root

- Stargaze starts from the current folder and walks up to the first folder whose
  `openspec/` contains `specs/`, `changes/`, or `config.yaml` / `config.yml`.
- `openspec/config.yaml` (or `config.yml`) is read for `schema` and `store`. Other keys
  are ignored.

## Changes

- **Active:** every folder in `openspec/changes/` except `archive`.
- **Archived:** every folder in `openspec/changes/archive/` whose name does not start
  with `.`. A `YYYY-MM-DD-` prefix with a valid date is shown as the archive date.
- **Metadata:** `.openspec.yaml` in a change folder supplies `schema`, `created`, and
  `skip_specs`. Unknown keys are ignored, as in OpenSpec.

## Schemas

- **Schema name:** the change's `.openspec.yaml`, then `config.yaml`, then `spec-driven`.
- **Lookup order:**
  1. the project: `openspec/schemas/<name>/schema.yaml`;
  2. the user folder: `$XDG_DATA_HOME/openspec/schemas`, else
     `%LOCALAPPDATA%\openspec\schemas` on Windows, else
     `~/.local/share/openspec/schemas`;
  3. the built-in `spec-driven` schema, a copy of the one in OpenSpec 2.3.0.

## Artifact status

- An artifact is **done** when its `generates` path exists as a file. If `generates` is
  a glob, at least one file must match.
- With `skip_specs: true`, an artifact that generates under `specs/` and is not done
  is **skipped**.
- Otherwise an artifact is **ready** when everything it `requires` is done or skipped,
  and **blocked** when it is not.

## Tasks

- The tasks file is the artifact named by the schema's `apply.tracks`, else the artifact
  with id `tasks`, else `tasks.md`. When it is a glob, the counts of all matching files
  are added up.
- A task is a list item (`-`, `*`, `+`, `1.`, `1)`) that starts with a checkbox holding
  at most one character. This is OpenSpec 2.3's rule:
  - `[x]` and `[X]`, with any spacing (`[ x ]`), count as complete.
  - `[ ]`, `[]`, and any other single character count as tasks that are not complete.
  - `[~]` and `[-]` are also shown as **in progress**. They are still not complete.
  - Links such as `- [Design](./design.md)` are not tasks.
- Stargaze adds, for display only:
  - the task number (`2.1`), read from the start of the text;
  - the enclosing `##` section;
  - the nesting level and the line number.
- **Section progress** is shown for each `##` section that contains tasks. Tasks before
  the first `##` heading form an unnamed section.

## Change state

Stargaze shows its own states. OpenSpec uses different labels, but the task counts are
the same.

| State         | Meaning                                                                    |
| ------------- | -------------------------------------------------------------------------- |
| `planning`    | The artifacts needed before implementation (`apply.requires`) are not done |
| `ready`       | They are done, and no task is complete or in progress                      |
| `in-progress` | Some tasks are complete or marked in progress                              |
| `complete`    | Every task is complete, and there is at least one                          |

A change with an unknown schema gets its state from its task counts alone.

## Specs and deltas

- **Main specs:** every `spec.md` in a sub-folder of `openspec/specs/`, including nested
  capabilities such as `identity/sessions`. Folders starting with `.` are skipped.
- **Requirement count:** the `###` headings under `## Requirements`. A spec without a
  `## Purpose` or `## Requirements` section counts 0, as in OpenSpec, and Stargaze shows
  a warning.
- **Delta specs:** in a change's `specs/` folder, Stargaze reads four section types:
  - `## ADDED Requirements` and `## MODIFIED Requirements`: their
    `### Requirement:` blocks and scenarios;
  - `## REMOVED Requirements`: requirement names, written as headings or as
    `` - `### Requirement: Name` `` bullets;
  - `## RENAMED Requirements`: `FROM:` / `TO:` pairs.
- Section titles are case-insensitive, and repeated sections are added together.
  Headings inside fenced code and a leading frontmatter block are ignored.

## Known differences and limits

- **Glob patterns:** `*`, `**`, and `?` are supported. Braces (`{a,b}`), character
  classes (`[abc]`), and extglobs (`+(a|b)`) are not. An artifact with such a pattern
  is shown as not done, with a warning.
- **Tasks inside fenced code blocks** are counted, as OpenSpec counts them. Headings
  inside code do not start a section.
- **Invalid `config.yaml`:** OpenSpec refuses to read the project. Stargaze reads it with
  default settings and shows a warning.
- **Invalid `.openspec.yaml`:** the change is shown with the default schema and a
  warning. Other changes are not affected.
- **`store:` in `config.yaml`:** changes kept in an OpenSpec store are not read in this
  version. Stargaze shows the project's local changes with a notice. When the project
  has its own `openspec/` folder, OpenSpec itself ignores the `store` setting and uses
  the local folder too.
- **Symbolic links** inside a change are followed only while they stay inside that
  change. Links in `openspec/specs/` are followed only while they stay inside
  `openspec/specs/`.
