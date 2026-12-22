# Design

## Context

- `HomeHeader` in `web/src/pages/home.tsx` toggles `RequestForm` under the title for both `propose` (New change) and `explore` (Ask). `RequestForm` in `web/src/components/requests.tsx` has a separate branch for `propose`: its own fields, state and validation.
- `PROPOSE_FIELDS` and `proposeText` are also used by the guided setup, through `onboarding-fields.tsx`.
- The guide and the guided setup are popups made of a fixed `div` with `role="dialog"`. They neither keep focus inside nor close on Escape.

See proposal.md for the why and `specs/agent-requests/spec.md` for the behavior.

## Goals / Non-Goals

**Goals:**
- A popup that looks like the existing guided setup, built only from the theme's tokens.
- Keyboard behavior from the browser, not from code of our own.

**Non-Goals:**
- Moving the other dialogs to the same element, or a shared dialog component. With one user it would be speculative; the next popup can extract it.

## Decisions

### Layout (chosen by the developer, 2026-12-22)

"Required first": Problem and Scope at full width, then Out of scope and Constraints in two columns. The hints of the required fields sit under their labels in muted text; those of the optional fields are placeholders inside the box (developer's review, 2026-12-22).

- **Frame:** the guided setup's: `max-w-2xl`, `bg-surface`, `border-border`, `rounded-md`, `p-5`, scrolling inside when the window is short. The page behind is dimmed like the guided setup's, with `surface-muted` at 80%.
- **Header:** the title "New change", a close button with the `x` icon, and one line: "Describe one focused change. The agent writes the plan for you to review."
- **Buttons:** bottom right, Cancel in the plain style and "Send to agent" in the accent style. The note about a busy agent stays, in muted text beside them.
- **Alternatives:** optional fields collapsed (hides out of scope, which keeps changes focused), or the same stacked form in a popup (keeps the look the change is meant to fix).

### Native `<dialog>` with `showModal()`

The browser then provides the focus trap, Escape, the inert page and focus returning to the button, for no JavaScript weight. It also sits above the docked conversation panel without a z-index.

- **Alternative:** the `div role="dialog"` used by the guided setup. It would need its own focus trap and Escape handling.
- **Click outside:** `<dialog>` ignores it by default, which is the behavior wanted for a form with typed text.

### Its own component

`NewChangeDialog` owns the propose fields, validation and sending, and calls `onSent(request)`. The propose branch leaves `RequestForm`, which keeps the single-text kinds. `PROPOSE_FIELDS` and `proposeText` stay where they are, so the guided setup is not touched.

- **Alternative:** wrapping `RequestForm` in a popup. It would add layout conditions to a form that already branches by kind.

### Confirmation (chosen by the developer, 2026-12-22)

The popup closes on success, and `HomeHeader` shows a `role="status"` line where the form used to open. Opening "New change" or "Ask" again clears it.

- **Alternative:** a confirmation inside the popup, as in the guided setup. It costs one more click.

### "Send now" in the accent color (developer's review, 2026-12-22)

The developer asked for a flashier "Send now" within the palette. The button on queued requests changes from the plain outline to the accent fill, like "Send to agent" in the popup. The `accent-contrast` on `accent` pair is already covered by `test/theme-contrast.test.ts`.

### Unsent text in `sessionStorage`

The answers are saved as the user types, under `stargaze.newChange`, the way the guided setup keeps its draft. When storage is blocked, the draft lasts until the page is reloaded.

- **Alternative:** asking "Discard your text?" on close. It interrupts the user and does not survive a reload.

## Risks / Trade-offs

- [While the popup is open, an agent prompt in the conversation panel cannot be answered] → Closing the popup keeps the text, so the user can answer and come back.
- [The size budget is nearly used: about 0.75 KB free] → Removing the propose branch from `RequestForm` offsets part of the new component. If the bundle still goes over, stop and ask the developer before changing the budget.
- [happy-dom may not trap focus or handle Escape like a browser] → Unit tests cover opening, closing through the dialog's `cancel` and `close` events, and content. Focus and layout are checked in a real browser.
