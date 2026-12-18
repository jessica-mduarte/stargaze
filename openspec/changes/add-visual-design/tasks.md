# Tasks

## 1. Visual decisions

- [x] 1.1 Take a screen inventory: list every route from the router and capture a screenshot of each with a fixture project, and verify the inventory in `design.md` covers every route
- [x] 1.2 Decide the layout and navigation structure (sidebar or top bar, content width, density, breadcrumb format, behavior at 640 px) by comparing sketches on real screens, and verify the choice is recorded in the Decision record
- [x] 1.3 Decide the color palette (base colors, accent, one color per state) for light and dark, and verify all text/background pairs pass the contrast ratios with a contrast checker before recording it
- [x] 1.4 Decide the typography (text font, monospace font, type scale) among open-license, self-hostable fonts, and verify the choice, license, and size are recorded and fit the 100 KB fonts-and-icons budget
- [x] 1.5 Decide the icon set and the state → icon mapping for every state, and verify the license and the full mapping table are recorded
- [x] 1.6 Create the original logo and favicon as SVG (plus a 32 px PNG fallback) in `web/public/brand/`, and verify they are legible at 16 px and 32 px on light and dark backgrounds and recorded
- [x] 1.7 Decide where the System / Light / Dark control sits, and verify the choice is recorded

## 2. Theme foundation

- [x] 2.1 Replace the placeholder theme values with the recorded palette as light and dark semantic token sets; verify a unit test that checks every text/background pair meets the contrast ratios in both modes
- [x] 2.2 Implement color modes (System default with live OS listener, manual choice in `localStorage`, `theme-init.js` setting `data-theme` before the app loads); verify component tests for each mode, the OS change, persistence, and that the attribute is set before the app mounts
- [x] 2.3 Self-host the recorded fonts (`woff2`, Latin subset, `font-display: swap`) and apply the type scale and monospace rules; verify the font files are in `dist/web`, fonts and icons total at most 100 KB, and a test that built files contain no URLs to other hosts
- [x] 2.4 Add the state registry (token, icon, label per state) with the chosen icon set, migrate every badge, chip, and pipeline step to it, and extend the lint check; verify component tests that each state renders its icon and label and that the lint check fails on a sample violation

## 3. Layout and navigation

- [x] 3.1 Build the layout shell (header with logo and color mode control, persistent navigation with current section marked, content area) and move all pages into it; verify component tests that each route marks the right section
- [x] 3.2 Add breadcrumbs to change and document pages; verify component tests that each earlier level links to its page
- [x] 3.3 Add focus styles and check keyboard order across the shell and controls; verify a component test that Tab reaches every navigation item and control in order with a visible focus style
- [x] 3.4 Implement the narrow-window layout (navigation menu below the breakpoint, wide content scrolling in its own box); verify with screenshots at 640 px of every route showing no horizontal page scroll
- [x] 3.5 Add the favicon and the `<project> · Stargaze` tab title; verify a request test that the favicon is served and a component test for the title

## 4. Apply to every screen

- [ ] 4.1 Restyle the home and change pages with the new tokens, registry, and layout; verify their component tests still pass and review screenshots in light and dark
- [ ] 4.2 Restyle the document viewer (headings, tables, code blocks, spec structure highlighting, raw view) and the review panel and diff view; verify their component tests still pass and review screenshots in light and dark
- [ ] 4.3 Restyle the specs, history, archived change, change log, logs, and group pages, plus the home groups section and group tags; verify their component tests still pass and review screenshots in light and dark
- [x] 4.4 Rebuild the home change list as state blocks with a table each (Change, Now working on, Tasks, Impact on specs, Documents), the one-line summary, collapsed change warnings, and the server's `impact` field; verify the home component tests cover every progress-overview scenario of this change and pass
- [ ] 4.5 Update the README with screenshots in light and dark mode, and verify the images render on the repository page

## 5. Integration checks

- [ ] 5.1 Do a full visual review of every route from the inventory in light, dark, grayscale, and at 640 px against the Decision record, and verify the lint checks and contrast test pass on the final code
- [ ] 5.2 Open the dashboard on a machine with the network disabled and verify fonts, icons, and logo load on every page, and that the `npm pack` size increase is noted in the README

## Workflow follow-up

- Archive this change with `openspec archive add-visual-design` after review.
