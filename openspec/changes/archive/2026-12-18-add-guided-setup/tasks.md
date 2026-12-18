# Tasks

## 1. Fields, examples and the request

- [x] 1.1 Add an `example` to every field of `ONBOARDING_FIELDS` and `PROPOSE_FIELDS` with the D3 texts, and show it under the hint on the onboarding page ("Example: …"), never as a placeholder. Verify with a component test that the Features field shows its example and starts empty
- [x] 1.2 Add the first change to the onboarding text (`## First change` with `###` headings, D4) and the new last sentence of `ONBOARD_LINE`. Verify with unit tests: no first change gives today's text; a described one adds the section; and the inbox test of the onboard line
- [x] 1.3 Share the draft between the page and the dialog (`change.<key>` keys) and show the page's note when a first change is in the draft (D5). Verify with component tests that the page keeps the dialog's answers and that sending from the page clears the draft

## 2. The guided setup dialog

- [x] 2.1 Build the `GuidedSetup` dialog with its four steps, Back, Next, Close and "Step N of 4", checking each step's required fields (D2). Verify with component tests for the three "Guided setup steps" scenarios
- [x] 2.2 Build the summary step with in-place editing, "Not given" for empty optional fields, and Send with the sent state (D6). Verify with component tests: an edit in the summary is sent, the request text equals the page's for the same answers, and the draft is cleared after sending
- [x] 2.3 Open the dialog from the guide's Steering step and from the home steering offer, only in an empty project (D1). Verify with component tests: offered with no steering and no active change, not offered when a change exists, and "Set up step by step" closes the guide and opens the dialog

## 3. Docs, size and checks

- [x] 3.1 Update the README ("Starting a project") and `docs/actions.md` with the guided setup and the described first change. Verify the docs tests pass
- [x] 3.2 Add the guided setup dialog to the screen inventory in `add-visual-design/design.md`. Verify the inventory lists it
- [x] 3.3 Run `npm run build` and `npm run size`. When web JavaScript exceeds the budget, ask the user to approve the exact new figure before changing `size-budget.json`. Verify `npm run size` passes
- [x] 3.4 Check end to end in an empty fixture copy with the real CLIs: open the guide, set up step by step with the example answers and a first change, send, and confirm the agent writes the steering and proposes that change. Record the result in the design
- [x] 3.5 Run `npm run lint`, `npm test` and `npm run size` on Windows and Linux CI (the user pushes). Verify both jobs pass
