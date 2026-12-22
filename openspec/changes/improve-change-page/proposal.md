# Proposal

## Why

The change page is where a plan is reviewed, approved and implemented, but it does not lead the user there. The links to the plan are at the bottom, under the tasks. Five equal-looking action buttons, plus a second button on the "Next" line, compete for attention. Sub-tasks are only indented, so it is hard to see which task they belong to.

## What Changes

- **Three panes:** in wide windows, the active changes are listed beside the open change, so the user can go from one to the next. This is option 4 of the "Stargaze UI options" page, which the developer picked on 2026-12-22. The rest of the page follows its look: title and actions on one line, then the phase track in a card.
- **Plan at the top:** one Plan section, right under the actions, replaces the separate Artifacts and Documents sections. Each artifact shows its status and opens its document. Delta specs and other files are listed there too.
- **Approve from the change page:** while a change is In review, the Plan section has the review controls for the whole change: message, **Approve** and **Request changes**.
- **One recommended action:** the next logical step is one button with a "Recommended" badge. The other actions are under **More actions**. The extra button on the "Next" line goes away on this page.
- **Sub-tasks under their parent:** sub-tasks are grouped under the task they belong to, with a connecting line and the parent's own count, such as "2 of 4 sub-tasks".

Not included:

- Steps, checks and session sections from the older harness prototype. They belong to other v2 changes.
- Links between a large change and the smaller changes it was split into. The developer chose sub-tasks only.
- Changes to the document page, Home, or how requests, gates and reviews work.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `progress-overview`: the change page gets the change list beside it, a Plan section near the top in place of the artifact pipeline and document links, and sub-tasks grouped under their parent task.
- `practice-guidance`: the next step is the one recommended action, and the others move under "More actions".
- `artifact-approvals`: the whole change can be approved, or changes requested, from the change page.

## Impact

- **Code:** web app only: `web/src/pages/change.tsx`, `web/src/pages/review.tsx`, `web/src/components/next-step.tsx`, `web/src/components/requests.tsx`, and their tests. No server, API, CLI or file format changes.
- **Docs:** `docs/guidance.md`, `docs/actions.md` and `docs/approvals.md`.
- **Other changes:** depends on no active change. The planned v2 changes that add to this page (`add-verify-checks`, `add-stepwise-apply`, `add-change-sessions`) will build on the new layout.
- **Weight:** no new dependency, asset, background work or startup cost. The change list uses project data the page already loads. The web JavaScript is at 74.7 of 75.0 KB, so the budget probably needs a small raise. Task 1.2 measures it, and the developer approves the new limit before it is changed.
