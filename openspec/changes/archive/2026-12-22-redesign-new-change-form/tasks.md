# Tasks

## 1. Popup

- [x] 1.1 Add `web/src/components/new-change-dialog.tsx`: a native `<dialog>` opened with `showModal()`, with the "Required first" layout from design.md, Problem focused on opening, and Escape, Cancel and the close button closing it; verify `web/src/components/new-change-dialog.test.tsx` covers the field order, the hints (visible for required fields, placeholders for optional ones), and each way to close without sending
- [x] 1.2 Move the propose validation and sending from `RequestForm` into the dialog, keeping `PROPOSE_FIELDS` and `proposeText` in `requests.tsx`; verify the existing propose tests pass against the dialog (missing problem or scope, headings in order, empty optional fields left out) and a new test shows a failed send keeps the popup open with its text
- [x] 1.3 Keep unsent answers in `sessionStorage` under `stargaze.newChange` and clear them after sending; verify tests for reopening after a close, for a new mount (reload), and for empty fields after sending

## 2. Home page

- [x] 2.1 Open the dialog from "New change" in `web/src/pages/home.tsx`, leave Ask opening under the title, and show the sent or queued confirmation there after the popup closes; verify the home propose test in `web/src/components/requests.test.tsx` and new tests for both confirmations
- [x] 2.2 Update the New change text in `docs/guidance.md` and `docs/actions.md` to describe the popup, and verify `test/docs.test.ts` passes

## 3. Check

- [x] 3.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size` (within the 64 KB budget), with no failing test that did not already fail before this change
- [x] 3.2 In a real browser, in light and dark mode and at 1400 and 400 pixels wide: Tab stays inside the popup, Escape returns focus to "New change", a click outside keeps it open, the page behind does not move, and all fields and buttons can be reached; review the screenshots with the developer
