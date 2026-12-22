# Proposal

## Why

Home was redesigned on 2026-12-22 as a UI-only change: a compact Changes window replaced the table of phase blocks, and the sections moved to a sidebar. The specs, the guidance docs and the README still describe the old page, so an agent that plans from them could bring the table back.

## What Changes

The specs are updated to describe the page as it is now:

- Home shows the summary line, then Groups, then a compact **Changes** window beside the narrower **Latest agent actions**.
- Each row of the Changes window shows the change's name, phase badge, task count and impact on the specs, and a "N problems" badge when its files have problems. The row opens the change's page.
- **Removed from Home**, and still on the change's page: review badge, group tags, gate-skipped mark, phase track, next step, current section, the list of problems and the state of each document.
- The sections are in a sidebar in wide windows and in a menu in narrow ones.
- The breadcrumb trail starts with **Home** instead of "Changes", as the sidebar does.

The work left to do is small: delete the code only the old table used, and update the docs, the README and its screenshots.

**Out of scope:** any other change to how Home looks, and showing the agent and model on each action, which needs data that is not recorded yet.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `progress-overview`: the Home layout, the change list and its rows, the problem badge, the name filter, and where the current section shows.
- `artifact-approvals`: the review state shows on the change page only.
- `change-groups`: group tags show on the change page only.
- `workflow-phases`: the phase track and the gate-skipped mark show on the change page only.
- `practice-guidance`: the next step shows on the change page only.
- `dashboard-appearance`: navigation in a sidebar, or a menu in narrow windows, and a breadcrumb that starts with Home.

## Impact

- **Code:** `web/src/theme/states.tsx`, `web/src/pages/home.tsx`, a comment in `web/src/app.tsx`, and the breadcrumb of the change, document, group and log pages. No server or API change.
- **Docs:** `docs/guidance.md`, `README.md` and the two Home screenshots in `docs/images/`.
- **Other changes:** depends on none. `add-agent-lanes` and `add-work-order` plan additions to Home and should build on this version of the specs. Their deltas touch other requirements.
- **Lightweightness:** no dependency, asset or background work is added. Web JavaScript shrinks slightly.
