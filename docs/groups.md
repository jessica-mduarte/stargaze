# Change groups

Real work rarely fits in one OpenSpec change. A group puts related changes together, such
as a release or a milestone, so the dashboard can show how far along the whole thing is
and which change comes next. A group keeps working after its changes are archived, and
it can list changes you have not created yet, so it doubles as a roadmap.

Groups are optional. Without a groups file, nothing changes.

## The groups file

Groups live in `openspec/.stargaze/groups.yaml`. You (or your agent) write it by hand;
Stargaze only reads it.

```yaml
groups:
  - id: v1
    title: First release
    description: Everything needed before the first public version
    changes:
      - add-login
      - add-profile
      - add-search
  - id: accounts
    title: Accounts
    changes:
      - add-login
      - add-password-reset
```

| Key           | Required | What it is                                                      |
| ------------- | -------- | --------------------------------------------------------------- |
| `id`          | yes      | A short name, used in the group's page address. Must be unique. |
| `title`       | yes      | The name shown in the dashboard.                                |
| `description` | no       | One line shown on the group's page.                             |
| `changes`     | no       | Change names, in the order you plan to do them.                 |

Other keys are ignored. A change can be in several groups.

## How changes are matched

Each name in `changes` is looked up in this order:

1. **An active change** with that name (`openspec/changes/<name>/`).
2. **An archived change** with that name once its date is removed:
   `add-login` matches `openspec/changes/archive/2026-11-02-add-login/`. If the name was
   archived more than once, the latest archive is used. You can also give the full
   archive folder name to pick one.
3. Otherwise the change is **planned**: it does not exist yet. It shows in the group, with
   no tasks and no link.

A mistyped or renamed change also shows as planned, so if a group lists a planned change
you did not expect, check its name.

## Progress

For each group the dashboard shows:

- **Changes done:** members that are complete (every task checked) or archived, out of
  all members. Planned members count as not done.
- **Tasks:** the checked and total tasks of the members that have tasks, added together.
  Archived members count with the tasks in their archived `tasks.md`.
- **Current change:** the first member, in the order listed, that is neither complete nor
  archived. The order is shown, not enforced: you can work on any member.

## When something is wrong

If the file is not valid YAML, the dashboard shows a warning with the line and no groups.
If one group has a problem (no `id` or `title`, an `id` already used, a change name that
is not text), that group or name is skipped with a warning, and the other groups still
show. The rest of the dashboard always keeps working.

To stop using groups, delete `openspec/.stargaze/groups.yaml`.
