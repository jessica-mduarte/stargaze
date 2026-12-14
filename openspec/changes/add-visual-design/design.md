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
- **Manual choice:** stored in `localStorage` (`stargaze.colorMode` = `system|light|dark`), so nothing is written to the project.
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

### D7. Verification
- **Contrast:** a unit test reads every text/background token pair for both modes and checks the ratios required by the spec.
- **No external hosts:** a test scans the built `dist/web` files for URLs to other hosts; plus a manual offline check.
- **Visual review:** screenshots of every route in light, dark and at 640 px, compared against the Decision record.

## Decision record

Filled in by the tasks in section 1. Each row is completed with the option chosen and the date before implementation uses it.

| Topic | Options considered | Chosen | Date |
|---|---|---|---|
| Layout and navigation (sidebar or top bar, content width, density, narrow-window behavior) | to explore | pending | |
| Color palette (base, accent, state colors, light and dark) | to explore | pending | |
| Typography (text font, monospace font, type scale) | to explore | pending | |
| Icon set and state → icon mapping | to explore | pending | |
| Logo and favicon | to explore | pending | |
| Placement of the color mode control | to explore | pending | |

## Risks / Trade-offs

- [The manual color mode is lost if the dashboard starts on a different port, because browser storage is per address] → The default port is stable (4747), so this is rare; the mode falls back to System, which is a safe default.
- [Fonts and icons make the package larger] → Latin-subset `woff2` files and tree-shaken icons; check the `npm pack` size in the integration checks.
- [A screen is missed in the restyle] → The screen inventory is taken from the router's route list, and the lint checks catch hard-coded colors and state styling outside the registry.
- [The logo or style ends up resembling another project] → Original artwork only, reviewed against spec-workflow-mcp and OpenSpec branding before it is recorded.
- [Visual decisions stall implementation] → Each topic is a single task with a recorded outcome; implementation tasks depend only on the topics they use.

## Migration Plan

No data migration. Users get the new look on the next `npx openspec-stargaze@latest`; there is no setting to keep the old look.
