# Tasks

The page itself is already built (see design.md, Context). These tasks finish the cleanup.

## 1. Unused code

- [x] 1.1 Remove `StateIcon` from `web/src/theme/states.tsx` if nothing outside tests uses it, and the `impactSize` re-export from `web/src/pages/home.tsx`, moving its test beside `web/src/components/impact.ts`; verify `npm run lint` and the moved test pass
- [x] 1.2 Correct the comment on `TopBar` in `web/src/app.tsx`, which still places the sections in the top bar, and verify it matches the layout
- [x] 1.3 Start the breadcrumb of the change, document, group and log pages with "Home", and verify the breadcrumb test in `web/src/pages/document.test.tsx` passes

## 2. Docs

- [x] 2.1 Update `docs/guidance.md`: the next step and phase track are on the change's page, Home lists changes in workflow order in the Changes window, and Project is in the sidebar; verify `test/docs.test.ts` passes and no "home row" or "blocks" text is left
- [x] 2.2 Retake `docs/images/home-dark.png` and `home-light.png` at their current pixel size and update their alt text in `README.md`; verify with the developer that the pictures show the current Home

## 3. Check

- [x] 3.1 Compare Home and a change page before and after in a real browser, in light and dark mode at 1400 and 640 px wide, and verify nothing looks different and each Home scenario in the specs holds
- [x] 3.2 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, and verify all pass within the 64 KB budget
