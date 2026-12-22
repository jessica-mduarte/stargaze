# Design

## Context

- The page is already built and tested: `web/src/pages/home.tsx` (Changes window, problem badge, spec impact, latest agent actions) and the sidebar in `web/src/app.tsx`. Home, notification and group tag tests were updated on 2026-12-22.
- The compact size of `PhaseTrack` had no user left and was removed with the page work, to keep the bundle within its budget. Some code still has no user: `StateIcon` in `web/src/theme/states.tsx`, and the `impactSize` re-export in `home.tsx`, which only a test imports.

## Goals / Non-Goals

**Goals:**
- Specs and docs that match the page the developer approved.

**Non-Goals:**
- Changing the page. Apart from the breadcrumb, anything that looks different after the cleanup is a mistake.

## Decisions

### The problem badge and the spec impact return to Home (chosen by the developer, 2026-12-22)

Rows show the name, phase, task count, problem badge, and one line with the spec impact. To fit it, Changes takes three fifths of the row and the latest agent actions two fifths, the reverse of the first version. Both scroll at the same height.

- **Alternative:** also bringing back the review badge. Home then would show when changes were requested or a plan was edited after approval. The developer chose to keep Home as it is.

### The badge is not a button

The row is one link, and the change page lists the problems, so the badge only shows how many there are. A button that expands the list, as in the old table, cannot sit inside a link.

## Risks / Trade-offs

- [Changes requested or a stale approval no longer show on Home; such a change shows only its phase] → The change page shows both.
- [`StateIcon` could be wanted again] → It is a few lines, kept in git history.
