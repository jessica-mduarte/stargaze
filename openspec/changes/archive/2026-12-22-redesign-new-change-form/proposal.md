# Proposal

## Why

The "New change" form opens as four plain stacked text boxes under the home page title. It stretches across the page, pushes everything else down, and gives optional fields the same weight as required ones. It is the first step of every change, so it should look deliberate and keep the user focused on describing one change well.

## What Changes

- **New change** on the home page opens a popup over the dimmed page instead of a form under the title.
- The popup's layout puts the required fields first:
  - Problem and Scope at full width, then Out of scope and Constraints side by side below them (stacked on a narrow screen);
  - the hints of Problem and Scope stay visible under their labels; those of the optional fields are placeholder text inside the box;
  - **Cancel** and **Send to agent** at the bottom.
- After a successful send the popup closes, and the home page confirms it with the request's number. When sending fails, the popup stays open with the error and the text.
- Closing the popup without sending keeps what was typed in that browser tab, so an accidental close loses nothing.
- **Send now** on a queued request takes the accent color, so it stands out from Cancel.

The fields, which of them are required, and the text sent to the agent stay the same.

**Out of scope:** the **Ask** form, the request forms on a change's page, and the archive dialog keep their current look.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agent-requests`: the new change form gains requirements for opening as a popup, confirming on the home page and keeping unsent text.

## Impact

- **Code:** a new `web/src/components/new-change-dialog.tsx`; `web/src/pages/home.tsx` (opens it and shows the confirmation); `web/src/components/requests.tsx` (the propose fields leave the shared `RequestForm`). No server or API change.
- **Docs:** `docs/guidance.md` and `docs/actions.md` mention the form.
- **Depends on:** no other change. `add-agent-lanes` also has a delta for `agent-requests`, but for other requirements.
- **Lightweightness:** no dependency, asset or background work. Web JavaScript grows by an estimated 0.4 KB gzip; about 0.75 KB of the 64 KB budget is free today.
