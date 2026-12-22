# Design

## Context

See proposal.md for the motivation. What shapes the approach:

- `web/src/pages/change.tsx` stacks header, `NextStepLine`, `SplitHint`, five buttons, requests, Artifacts, Tasks, Spec changes, Documents and Review history. Archived changes use the same page, read-only.
- `NextStepLine` is also used by Notices on Home. Its buttons send at once, while the page's own buttons open a form or dialog.
- `useDocumentReview(changeId, file)` in `web/src/pages/review.tsx` returns the review panel. The scope choice only shows when `file` belongs to an artifact; otherwise the scope is the whole change.
- `Task.level` gives the nesting, in file order. There is no parent link.
- The shell already loads `/api/project`, which has every active change with its phase and progress.
- The page column is at most 72rem wide, beside a 14rem sidebar. The conversation window floats, so it takes no width.
- The web JavaScript is at 74.7 of 75.0 KB gzip.

The look comes from option 4, "Three panes", of the "Stargaze UI options" page, picked by the developer on 2026-12-22 ("I like number 4"). `harness-ui-plan.md` does not cover it, so task 1.1 confirms it on the real page first.

## Goals / Non-Goals

**Goals:**

- The way from opening a change to approving its plan needs no scrolling on a normal laptop window.
- Reuse the current components, API and state registry; add as little JavaScript as possible.

**Non-Goals:**

- A list beside the document, log or archived pages.
- Changing Notices on Home, or the immediate send of its buttons.
- Checking declared dependencies before recommending Implement. It is still refused with the notice that names them, as today.
- Treating flat tasks numbered like sub-tasks (`2.3.1` with no indent) as sub-tasks. Nesting stays what it is in the file, as in task delegation.

## Decisions

### D1. Layout

```text
Sidebar │ Changes        │ Home › add-login
        │ ▌add-login     │ add-login  In review  Not reviewed     [Review the plan · Recommended] [More actions]
        │   In review 0/9│ ┌ phase track, progress ───────────────┐
        │  add-search    │ └──────────────────────────────────────┘
        │   Applying 4/11│ ┌ Plan ────────────────────────────────┐
        │                │ │ proposal ✓  specs ✓  design ✓  tasks ✓│
        │                │ │ Message […]  [Approve] [Request …]   │
        │                │ └──────────────────────────────────────┘
        │                │ Requests · Tasks · Spec changes · Review history
```

- **The list is part of the change page**, not of the shell, so other pages keep their width. It is a 16rem column, sticky like the sidebar, and scrolls by itself. The open change has an accent edge and `aria-current="page"`.
- **It shows from 1280 px** (`xl`). Below that the detail would be narrower than about 45rem; Home and the breadcrumb do the same job.
- **Order:** the same as the Changes window on Home. The ordering moves from `home.tsx` to a shared helper, so the two cannot differ.
- **Width:** the change page may use more than 72rem when the list is shown, so the detail is not squeezed.

Alternative: replace the page with a master-detail view at `/changes`. Rejected: Home already is the list, and it would change navigation the developer settled on 2026-12-22.

### D2. One Plan section instead of Artifacts and Documents

Each artifact is a card with its name, state mark and what it waits for. A finished single-file artifact links to its document. The specs artifact lists its delta specs as links. "Other files" follow. The data comes from `change.artifacts` and `documentList(change)`. With an unknown schema there are no artifacts, so the section shows the explanation and the plain document links.

The Spec changes section stays: it says what the deltas do, not where the files are.

Alternative: only move Documents up. Rejected: two lists of nearly the same names would sit next to each other.

### D3. Approve from the change page

In phase In review, the Plan section shows the panel from `useDocumentReview` with no file, which already means the whole change. Approval, pending comments and errors behave the same because it is the same code. The panel stays below the document links, so reading comes first.

Approving without opening a document becomes possible. It already is on a document page, where approving the whole change does not need the other documents open.

Alternative: only a prominent link to the first document. Lighter, but the user asked for approving to be easier too, and comments left on several documents have no single place to be sent from.

### D4. One recommended action

`nextStep()` stays the only source of what comes next. The bar shows its action as the primary button, with a "Recommended" badge inside the button so it is part of the button's accessible name. The page no longer uses `NextStepLine`; its label ("Review the plan before implementing") stays as a line of text by the buttons.

| Phase            | Recommended                                        | Beside it | Under More actions                              |
| ---------------- | -------------------------------------------------- | --------- | ----------------------------------------------- |
| Planning         | Revise plan, with the next step's text filled in   |           | Implement, Verify, Other, Archive               |
| In review        | Review the plan (link to the first document)       |           | Revise plan, Implement, Verify, Other, Archive  |
| Approved         | Implement                                          |           | Revise plan, Verify, Other, Archive             |
| Applying         | Implement                                          |           | Revise plan, Verify, Other, Archive             |
| Ready to archive | Archive                                            | Verify    | Revise plan, Implement, Other                   |

- **The button opens the form**, as the bar does today, and no longer sends at once. The form is where the model, delegation and "up to a section" are chosen. Revise uses the form's existing `initialText`.
- **More actions** is a button with `aria-expanded` that shows the other buttons in a row under it. No popup menu: it needs no focus handling and less code. It closes when an action is chosen.
- **No recommendation while a request is open** uses the same rule as Notices: queued, paused or taken, or the current request of a lane. A request sent to a terminal session does not count, because Stargaze never learns that it finished. The rule moves out of `notices.tsx` into a shared helper. All actions are then under More actions, and the text line names the request.

Alternative: keep all five buttons and only add the badge. The developer chose the menu.

### D5. Sub-tasks

A small pure function turns the flat list of a section into a tree by `level`. `TaskRow` renders its children in a nested `<ul>` with a left border as the connecting line, replacing the margin per level. A parent shows "N of M sub-tasks", counting every task below it. Section and change totals keep coming from the server. The parent's own checkbox is shown as it is in the file, even when all its sub-tasks are ticked, because OpenSpec counts it separately.

A child whose level skips one (no parent at that level) goes under the nearest task above it with a lower level, so nothing is lost.

Alternative: collapsible groups. Rejected: more state and code, and the point is to see the relation.

### D6. Archived changes

They use the same Plan section and sub-task groups, without the list, actions or review controls.

### D7. Colors

Semantic tokens and the state registry only. The option 4 mockup's own colors and phase bars are not copied: the current phase track stays.

## Risks / Trade-offs

- [The JavaScript budget has 0.3 KB left] → Task 1.2 measures the prototype. Removing the Documents section and the page's use of `NextStepLine` gives some back. Any raise is the developer's decision, set close to the measured size.
- [Archive and Implement are one more click away in early phases] → They are only out of the way when they are not the next step. The gates already discourage them there.
- [Approving without reading] → The document links come first in the section, and the recommended button is "Review the plan", not "Approve".
- [Existing tests look for the five buttons and the artifact list] → `change.test.tsx` and `requests.test.tsx` are updated in the same task as the code they cover. No check is dropped, only where the element is found.
- [Later v2 changes add cards to this page] → They add sections under the Plan section; nothing here depends on their absence.
