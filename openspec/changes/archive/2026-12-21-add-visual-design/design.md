# Design

## Context

- `add-stargaze-dashboard` built the frontend (Preact, wouter with hash location, Vite, Tailwind) on one theme file, `web/src/theme/`, with CSS variables for colors, semantic state colors, fonts, sizes, spacing, radii and shadows. A lint check forbids hard-coded colors outside that file. Its values are placeholders: light only, system fonts, gray scale with one accent.
- Screens that exist when this change starts: home, change, document (with review panel and diff), specs, history, archived change, change log timeline, logs page, the home groups section, and the group page. The navigation is a basic placeholder.
- The server sends `Content-Security-Policy: default-src 'self'`, so inline scripts and styles from other hosts are blocked. Stargaze makes no network calls of its own.
- Stargaze is written from scratch and is not affiliated with spec-workflow-mcp or OpenSpec: the logo and visual style must be original and must not imitate either project's branding.

## Goals / Non-Goals

**Goals:**
- Make the visual choices deliberately, one at a time, against real screens, and record them before building.
- Change values and shared components, not page logic: page code should barely change.
- Keep accessibility (contrast, not relying on color, keyboard) testable.

**Non-Goals:**
- User-defined themes or a theme editor.
- Animations beyond short, subtle transitions; illustrations; a marketing website.
- Internationalization.

## Decisions

### D1. Decide first, then build
- Each visual topic (layout and navigation, palette, typography, icons, logo) is explored with a few options rendered on real dashboard screens using fixture data, compared side by side, chosen by the project owner, and written into the Decision record below.
- Implementation tasks only start once the topics they use are recorded.
- **Alternative: decide while coding.** Faster to start, but leads to repeated restyling and an inconsistent result.

### D2. Two token sets, switched by an attribute
- The theme defines base colors once and semantic tokens (`surface`, `text`, `muted`, `border`, `accent`, `focus`, state tokens) twice: under `:root` (light) and `[data-theme="dark"]`.
- **System mode:** `prefers-color-scheme` decides which set applies, and a `matchMedia` listener switches live.
- **Manual choice:** one switch toggles Light and Dark, with the current mode written beside it ("Light mode" or "Dark mode"; switch changed 2026-12-18 from a button labeled with the other mode; decided 2026-12-14: no separate System option; the system setting applies until the first switch). Stored in `localStorage` (`stargaze.colorMode` = `light|dark`), so nothing is written to the project.
- **No flash:** a tiny script file (`theme-init.js`, served from the same origin, so it passes the CSP) runs in `<head>` before the app and sets `data-theme` from the stored choice.
- **Alternative: Tailwind's `dark:` variant on every element.** Doubles class names on every component; switching values in one place is simpler.

### D3. One state registry
- A single map from each state to `{token, icon, label}` drives every badge, chip and pipeline step, so a state cannot look different on two pages.
- The lint check from the first change is extended to fail on icon or color choices for states made outside the registry.

### D4. Self-hosted fonts
- Font files (`woff2`, Latin subset) are bundled in the package and loaded with `@font-face` and `font-display: swap`, with system fonts as fallback.
- Only fonts under open licenses (for example SIL OFL) are considered.
- **Budget:** fonts and icons together stay within 100 KB. Each weight costs about 15–25 KB, so the choice limits the number of families and weights; system fonts (0 KB) remain the fallback option.

### D5. Icons and logo
- One SVG icon library with Preact support, tree-shaken so only used icons ship, under a permissive license. Its bundled size counts toward the 100 KB budget.
- The logo is an original SVG with a version for small sizes (16/32 px favicon) and works on both backgrounds (single color via `currentColor`, or one variant per mode). A PNG favicon fallback is generated from it.

### D6. Layout and navigation shell
- One layout component owns the header (logo, color mode control), the navigation, breadcrumbs and the content area; pages render only their content.
- Below a breakpoint (at or above 640 px) the navigation collapses into a menu button, and wide content scrolls inside its own box.
- The dashboard calls the coding agent "the agent", never "Claude" or "Claude Code" (decided 2026-12-18). The only exception is the message that says which program to install when it is missing.

### D7. Home page change list for non-programmers
- Decided 2026-12-14. One block per state, ordered by what is moving now: in progress, ready, planning, complete. Each block has a plain one-sentence hint and a table with the columns Change, Now working on, Tasks, Impact on specs and Documents. The state blocks replace the state filter, and a single summary line replaces the summary cards.
- **Spec impact:** the requirements a change adds, modifies, removes and renames are summed. 0 is None, 1–3 Small, 4–9 Medium, 10+ Large, drawn as `▮▯▯` marks with the label. The server computes it from deltas the reader already parses, at no extra cost.
- **Documents:** shows "N of M written" plus the names of blocked artifacts, not one chip per artifact. The change page still shows the full pipeline.
- Warnings in a row are hidden behind a "⚠ N problems" button so they don't crowd the table.
- The look will be polished after every implementation is done. The structure is settled now.

### D8. Verification
- **Contrast:** a unit test reads every text/background token pair for both modes and checks the ratios required by the spec.
- **No external hosts:** a test scans the built `dist/web` files for URLs to other hosts; plus a manual offline check.
- **Visual review:** screenshots of every route in light, dark and at 640 px, compared against the Decision record.

## Screen inventory

Taken from the router in `web/src/app.tsx` on 2026-12-14 (task 1.1), with screenshots at 1280 px of a demo project: the `sample` fixture plus a groups file, a pending review on `add-login`, and a stale approval on `add-export`'s proposal. Every screen sits inside the shared shell (top bar with the project name, navigation to Changes, Specs, History and Logs, and the notifications button).

Updated 2026-12-18 after add-dashboard-actions and add-dashboard-session: the routes are unchanged, but the shell and some screens gained elements, marked *(new)* below.

- **Shell (new):** the agent line under the top bar (session state, Start session, Answer, the connected terminal session, the connect line with a copy button) and the session panel, which opens from every page as a full-height panel on the right.
- **Planned by add-project-onboarding and add-practice-guidance (added 2026-12-18):** the setup page (folder path, confirm, running state, outcome), the `/onboarding` questionnaire, the tutorial dialog and its Guide button in the top bar, the structured New change form, the project health list and Validate result on the home page, the next-step line on change pages and home rows, the split hint, and the steering question in the archive dialog.
- **Planned by add-guided-setup (added 2026-12-18):** the guided setup dialog (four steps with "Step N of 4", each field's hint and example, the summary with "Not given" entries, the sent state), its "Set up step by step" button on the guide's Steering step and in the home steering offer, and the note on the onboarding page about a first change it does not send.
- **Planned by add-agent-choice (added 2026-12-18):** the agent picker beside Start session and on the setup page (a list of the installed agents, hidden when only one is installed), the "no supported agent" message, and the agent line without the connect line when the chosen agent is not Claude Code. The web JavaScript is 56.0 of 57 KB after it, so the restyle will need a new budget figure: on 2026-12-18 the user approved 62.0 KB gzip (`scripts/size-budget.json`), after the state registry and icons brought it to 57.7 KB.
- **Session panel (new):** header with Stop, Stop session and Close; the conversation (user messages, Markdown answers, muted tool lines, turn notices); permission cards (summary, details, Allow, one button per broader choice, Deny); question cards (options, own answer, Send answer); the waiting count; the message box.

| Route | Screen | Main elements |
|---|---|---|
| `/` | Home | *(new)* New change and Ask the agent forms, the request list; project summary cards, groups section, name and state filters, change rows (state and review badges, group tags, current section, artifact chips, progress bar, warnings), empty-project guidance |
| `/changes/:id` | Change | Header (state, review and group badges, path, schema, log link, progress), *(new)* agent actions (continue, apply, ask), the archive button and dialog (unfinished-work consent, command result), the change's request list, artifact pipeline, tasks by section, delta specs, documents, review history |
| `/changes/:id/log` | Change log | Totals, task blocks with completions, labels, file lists with line counts, notes, warnings |
| `/changes/:id/docs/*` | Document | Document list and table of contents, path and actions (raw markdown, changes since review, copy path), review panel (state, scope, message, approve or request changes, line comments), rendered markdown with spec structure highlighting |
| `/changes/:id/docs/*`, diff on | Diff view | Change summary line and a line diff with unchanged lines folded |
| `/changes/:id/docs/*`, raw on | Raw view | The file as plain text |
| `/groups/:id` | Group | Title, description, progress line and bar, numbered members with state badges (including archived and planned), current marker, sections, progress |
| `/specs` | Specs | Main specs with requirement counts |
| `/specs/*` | Spec document | Rendered spec with requirements and scenarios |
| `/history` | History | Archived changes, newest first, with archive dates |
| `/history/:id` | Archived change | The change screen, read-only, with its archive date |
| `/history/:id/log` | Archived change log | The change log, read-only |
| `/history/:id/docs/*` | Archived document | The document screen without the review panel |
| `/logs` | Logs | Search box, change filter, matching entries with their change, task and files |
| any other | Page not found | Heading only |

## Decision record

Filled in by the tasks in section 1. Each row is completed with the option chosen and the date before implementation uses it.

| Topic | Options considered | Chosen | Date |
|---|---|---|---|
| Layout and navigation (sidebar or top bar, content width, density, narrow-window behavior) | A: top bar, conversation over the page; B: left sidebar, conversation docked right (three columns); C: top bar, conversation docked right on wide screens | C, confirmed by the user on 2026-12-18 from the sketch of real screens. Top bar: logo, project name, navigation, then on the right the session button (state and waiting count; it opens the conversation), Guide and the color mode switch; at 640 px Guide and the switch move into the menu. Home: New change, Ask and Validate beside the heading; project health in a box between the summary line and the state blocks; each change's next step under its name in the Change column. The conversation panel is 420 px, titled Conversation, with no cost and no product name; the message box says "Message Agent". With the conversation open the content narrows instead of being covered. Content up to about 1150 px, comfortable density, breadcrumbs `Changes › add-login › design.md`; at 640 px the navigation becomes a menu button and the conversation fills the screen | 2026-12-18 |
| Color palette (base, accent, state colors, light and dark) | Neutral placeholder colors; black and white with color only in badges | Black and white everywhere, color only inside badges (see Palette below). Light: maximum contrast. Dark: soft graphite, not pure black and white. On 2026-12-18 the user chose option 1–4 from the sketch (today; 1–3; 1–4): a few more colored signals, see "Color beyond badges" | 2026-12-14, 2026-12-18 |
| Typography (text font, monospace font, type scale) | Wordmark: JetBrains Mono Bold as a font file (20–45 KB) or as outlines. Text: A, the system font with JetBrains Mono; B, Inter with JetBrains Mono (about 70 KB); C, IBM Plex Sans with Plex Mono (about 80 KB) | Wordmark: "Stargaze" in JetBrains Mono Bold (SIL OFL 1.1) as one SVG path, about 2.5 KB. Text: A, chosen by the user on 2026-12-18 from the sketch. The system font stack (`'Segoe UI', system-ui, -apple-system, Ubuntu, Cantarell, sans-serif`), 0 KB. Monospace: JetBrains Mono Regular and Bold (SIL OFL 1.1), self-hosted Latin-subset `woff2`, about 40 KB, for change and spec names, paths, task ids, commands and diffs. Scale: 28 / 22 / 18 / 15 (body) / 13 px (metadata), line height 1.45 | 2026-12-14 (wordmark), 2026-12-18 |
| Icon set and state → icon mapping | Lucide (ISC), Phosphor (MIT), Heroicons (MIT) | Lucide (ISC), chosen by the user on 2026-12-18. Only the SVGs used are copied into the source (about 5 KB), no package; 1.75 px stroke, `currentColor`. Mapping in Icons below. Validate uses `badge-check` (the user rejected `shield-check`) | 2026-12-18 |
| Logo and favicon | 2026-12-14: a four-pointed star. 2026-12-21, redrawn because four-pointed sparkles are a cliché of AI tools: an eye with a five-pointed star as the pupil (outline, glint and constellation versions), then diagonal versions (tilted outline eye, solid eye with a star cut out, a lid over a star, an eye gazing at a star outside it, a solid eye with a star in the pupil) | H, chosen by the user on 2026-12-21: a solid almond eye tilted 32° up to the right, a round pupil cut out of it (even-odd fill, no mask) and a five-pointed star upright in the pupil, looking up at the stars. Takes the text color, so black in light mode and light in dark mode; 22 px in the header next to the 20 px wordmark. Favicon: the same mark in `web/public/brand/favicon.svg` (dark on a light system theme, light on a dark one) and `favicon-32.png` (dark mark with a thin white outline), checked at 16 and 32 px on light and dark tabs; at 16 px the star reads as a dot in the pupil. Star field: text stars in the side margins (see below) | 2026-12-14, 2026-12-21 |
| Restyle details (section 4) | — | Chosen by the user on 2026-12-21 while restyling. Margin stars never cross into the content: each margin box ends 1rem before the content column and is sized from the main area, so the session panel is accounted for; below the width that leaves room for them, they are hidden (changed on 2026-12-21 from allowing overlap, which looked bad over containers). While the home page shows the steering offer, the project health box leaves out its "no steering" item. Implementation log labels are outline badges in the state registry, the same on the change log and the Logs page: closed `clock`, reopened `rotate-ccw`, same save `link`, no statistics `circle-slash`. Validate's "with no tokens" hint moved into the button's tooltip, since the button now sits beside the heading | 2026-12-21 |
| Placement of the color mode control | A System / Light / Dark selector; a two-way button | A switch at the right end of the top bar, after the notifications button, with the current mode written beside it ("Light mode" or "Dark mode") | 2026-12-14, switch 2026-12-18 |

### Palette

Chosen 2026-12-14. Every pair below was checked with the WCAG formula: text at least 4.5:1, focus ring and control borders at least 3:1, in both modes.

| Token | Light | Dark | Use |
|---|---|---|---|
| `surface` | `#FFFFFF` | `#161616` | Page background |
| `surface-muted` | `#F0F0F0` | `#212121` | Code, highlighted rows, progress track |
| `text` | `#0A0A0A` | `#DCDCDC` | Text (13.2:1 in dark, 19.8:1 in light) |
| `text-muted` | `#595959` | `#9A9A9A` | Secondary text (at least 5.7:1) |
| `border` | `#0A0A0A` | `#707070` | Cards, buttons, inputs (at least 3.2:1 in dark) |
| `border-subtle` | `#D9D9D9` | `#2C2C2C` | Inner dividers |
| `accent` / `accent-contrast` | `#0A0A0A` / `#FFFFFF` | `#CFCFCF` / `#161616` | Progress bars, primary button, active filter, current item |

**Badge fills**, the only hues, the same in both modes, with `#0A0A0A` bold text (at least 7.5:1). One meaning per color everywhere:

| Fill | Meaning |
|---|---|
| Violet `#B794F6` | Planning |
| Blue `#63B3ED` | Ready, artifact ready, requirement renamed |
| Amber `#F6C343` | In progress, requirement modified |
| Green `#5FD38D` | Complete, artifact done, approved, requirement added |
| Cyan `#4FD1C5` | Review pending |
| Orange `#F6965A` | Stale approval |
| Red `#F47C7C` | Artifact blocked, changes requested, requirement removed |
| Gray `#B3B3B3` | Archived, artifact skipped |
| Outline only, no fill | Planned (dashed), not reviewed, group tags |

**Color beyond badges**, chosen 2026-12-18 (option 1–4). Everything else stays black and white.

1. The state icon in front of each change name takes its state color.
2. Warnings (project health, "the agent is waiting for you") are amber and errors (failed validation) red, as text and icon.
3. Diff lines get a light green (added) or red (removed) background, still with their `+`/`−` marks.
4. Each progress bar fills in its change's state color.

Text and icons can't use the badge fills on white, so each state has a text-safe color. In dark mode the badge fills themselves are used. Checked with the WCAG formula:

| State | Light (on `#FFFFFF`) | Dark (on `#161616`) |
|---|---|---|
| Planning | `#6B46C1` (6.4:1) | `#B794F6` (7.4:1) |
| Ready | `#1D6FB8` (5.2:1) | `#63B3ED` (7.9:1) |
| In progress, warning | `#8A5A00` (5.9:1) | `#F6C343` (11.0:1) |
| Complete, approved | `#1E7A46` (5.4:1) | `#5FD38D` (9.6:1) |
| Review pending | `#0F766E` (5.5:1) | `#4FD1C5` (9.7:1) |
| Stale | `#B4510F` (5.1:1) | `#F6965A` (8.1:1) |
| Blocked, changes requested, error | `#B42318` (6.6:1) | `#F47C7C` (6.9:1) |
| Archived, skipped | `#595959` (7.0:1) | `#B3B3B3` (8.6:1) |

Diff backgrounds: added `#E7F6EC` light, `#16301F` dark; removed `#FDE8E8` light, `#3A1D1D` dark (text on them at least 10:1). Links, task marks and delta counts keep the text colors. Artifact pipeline steps are black and white cards with a colored badge inside, and spec sections keep a neutral side bar with only their label colored.

### Icons

Lucide, chosen 2026-12-18. Each state shows its icon and its label, inside the badge and, colored, before the change name.

| State | Icon |
|---|---|
| Planning | `pencil` |
| Ready | `circle-dot` |
| In progress | `loader-circle` |
| Complete | `circle-check` |
| Review pending | `scan-eye` (was `eye` until 2026-12-21, when the logo became an eye) |
| Approved | `check` |
| Changes requested | `message-square-warning` |
| Stale approval | `clock` |
| Blocked | `lock` |
| Archived | `archive` |
| Skipped | `circle-slash` |
| Planned | `circle-dashed` |
| Not reviewed | `circle` (proposed 2026-12-18, to confirm) |
| Artifact done, ready, blocked, skipped | `circle-check`, `circle-dot`, `lock`, `circle-slash` |
| Log labels: closed, reopened, same save, no statistics | `clock`, `rotate-ccw`, `link`, `circle-slash` (outline badges, 2026-12-21) |
| Requirement added, modified, removed, renamed | `plus`, `pencil`, `minus`, `arrow-right-left` (proposed 2026-12-18, to confirm) |

The registry is `web/src/theme/states.tsx` and the icons are copied from Lucide 1.94.0 into `web/src/theme/icons.tsx`; both licenses ship in `web/public/licenses/`.

Interface: New change `plus`, conversation `message-circle`, Validate `badge-check`, warning `triangle-alert`, error `circle-x`, document `file-text`, Guide `book-open`, Stop `square`, light and dark mode `sun` and `moon`.

### Star field

Chosen 2026-12-14, to live up to the name. Text characters scattered in both side margins, outside the content column: five-pointed stars (`★` `☆`) plus `+` and `·` specks (changed on 2026-12-21 from four-pointed stars, to match the star in the logo's pupil). 30 per side, from about 5 to 30 px (made smaller on 2026-12-18: the larger ones distracted; more, larger and brighter again on 2026-12-21, once they no longer cross the content, because they had become too faint to see) (mostly small, a few large) and with opacity varied from 55% to 100% for depth, in the text color (dark in light mode, light in dark mode). Fixed while the page scrolls, same layout on every visit (seeded), no animation, hidden from assistive technology and from pointer events. Shown only when the window is at least 1120 px wide (changed from 1280 px on 2026-12-14 so it shows on common laptop windows), so it never overlaps content. Margin stars keep 4 rem clear under the top of the window, and the header sits above them on an opaque background, so no star crosses the header. Small clusters (6 to 10 stars, up to 16 px) also fill the empty right half of the home page's "Changes" and "Groups" heading lines and the gap above them.

## Risks / Trade-offs

- [The manual color mode is lost if the dashboard starts on a different port, because browser storage is per address] → The default port is stable (4747), so this is rare; the mode falls back to System, which is a safe default.
- [Fonts and icons make the package larger] → Latin-subset `woff2` files and tree-shaken icons; check the `npm pack` size in the integration checks.
- [A screen is missed in the restyle] → The screen inventory is taken from the router's route list, and the lint checks catch hard-coded colors and state styling outside the registry.
- [The logo or style ends up resembling another project] → Original artwork only, reviewed against spec-workflow-mcp and OpenSpec branding before it is recorded.
- [Visual decisions stall implementation] → Each topic is a single task with a recorded outcome; implementation tasks depend only on the topics they use.

## Migration Plan

No data migration. Users get the new look on the next `npx openspec-stargaze@latest`; there is no setting to keep the old look.
