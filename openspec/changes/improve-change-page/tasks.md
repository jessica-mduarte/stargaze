# Tasks

## 1. Confirm the look

- [ ] 1.1 Prototype the new change page on a copy of the sample project (In review, Applying with sub-tasks, Ready to archive, a paused request, archived; light and dark; 1400, 1280 and 640 px), save the screenshots in `C:\dev\stargaze-new-change\change-page`, and get the developer's approval of the look before 2.1
- [ ] 1.2 Build the prototype, run `npm run size`, and report the web JavaScript size; if it is over 75.0 KB, get the developer's approval of a new limit before changing `scripts/size-budget.json`, and verify `npm run size` passes

## 2. Plan section and approval

- [ ] 2.1 Replace the Artifacts and Documents sections with one Plan section under the actions (design D2), and verify component tests for a done artifact's link, a blocked artifact, two delta specs, other files, an unknown schema and an archived change
- [ ] 2.2 Show the whole-change review controls in the Plan section while the change is In review (design D3), and verify component tests for approving, requesting changes with and without a message, a waiting comment from a document, and no controls in the other phases
- [ ] 2.3 Update `docs/approvals.md` for approving from the change page, and verify `test/docs.test.ts` passes

## 3. Recommended action

- [ ] 3.1 Move the "request is open" rule out of `notices.tsx` into a shared helper, and verify the Notices tests still pass and a helper test covers queued, paused, taken, a lane's current request, and one sent to a terminal session
- [ ] 3.2 Show the next step as the one primary button with the "Recommended" badge and the rest under "More actions" (design D4), and verify component tests for every phase in the design's table, the filled-in revise form, the implement gate notice opened from "More actions", and keyboard use
- [ ] 3.3 Recommend nothing while a request of the change is open, and verify component tests for running, paused, sent to a terminal session, and finished without a reload
- [ ] 3.4 Update the parts of `docs/actions.md` and `docs/guidance.md` that name the change page's buttons and the "Next" line, and verify by reading them against the running page

## 4. Sub-tasks

- [ ] 4.1 Build the task tree from the flat list (design D5), and verify unit tests for one level, two levels, a skipped level, and a section with no sub-tasks
- [ ] 4.2 Show sub-tasks as a joined group under their task with "N of M sub-tasks", and verify component tests for the count, the nested list, the highlighted current sub-task, and unchanged section totals

## 5. Three panes

- [ ] 5.1 Move the Changes window's ordering from `home.tsx` into a shared helper, and verify the Home tests still pass
- [ ] 5.2 Show the change list beside an active change from 1280 px (design D1), and verify component tests for the order, the marked open change, opening another change, a live task count, and no list on an archived change
- [ ] 5.3 Lay out the title line, actions and phase card as approved in 1.1, and verify with screenshots at 1400, 1280, 1024 and 640 px, in light and dark, that nothing overlaps and the page does not scroll horizontally

## 6. Integration checks

- [ ] 6.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, and verify all pass
- [ ] 6.2 In a real browser on a copy of a project, open a change that is In review, read the proposal, approve from the change page, and verify that Implement becomes the recommended action, and that with 40 tasks at 1400 x 900 px the proposal link shows without scrolling
