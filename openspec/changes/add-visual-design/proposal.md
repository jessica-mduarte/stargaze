# Proposal

## Why

`add-stargaze-dashboard` ships a neutral, functional look on purpose: colors, fonts, and spacing come from one theme file with placeholder values. Stargaze is meant to be used every day, often next to an editor for long sessions, so it needs a coherent identity, a dark mode, and navigation that stays easy as approvals and logs add more screens. Doing this last means the visual decisions are made against real screens with real data instead of guesses.

## What Changes

- **Light and dark mode:** follows the operating system by default, with a manual System / Light / Dark choice remembered in the browser.
- **Logo:** an original Stargaze logo in the navigation header, a favicon, and a tab title that names the project.
- **Color palette:** final base colors, accent, and one consistent color per state (change states, planned group members, artifact status, delta operations, review states, log labels), readable in both modes.
- **Typography:** one text font and one monospace font (for code, file paths, task ids, and commands), with a type scale.
- **Layout:** page structure, content width, density, and behavior in narrow windows next to an editor.
- **Icons:** one icon set, with each state always shown as icon + text, never color alone.
- **Navigation:** persistent navigation with the current section marked, breadcrumbs on change and document pages, and full keyboard access.
- Applies to every screen, including the approval, log, and group screens from the earlier changes.
- All fonts, icons, and images ship inside the package: the dashboard still makes no requests outside the local server.
- The specific choices (which colors, fonts, icons, layout) are decided during this change and recorded in `design.md` before being built.

## Capabilities

### New Capabilities
- `dashboard-appearance`: Color modes, contrast and state presentation, brand identity, typography, self-contained assets, navigation, keyboard access, and narrow-window layout of the dashboard.

### Modified Capabilities
<!-- None: the content of each page stays as specified by its own capability; this change owns how pages look and how they are reached. -->

## Impact

- Depends on `add-stargaze-dashboard`, `add-artifact-approvals`, `add-implementation-logs`, and `add-change-groups` being implemented, so every screen exists when it is restyled.
- Frontend only (`web/`): theme values, layout and navigation components, badges, brand assets (`web/public/brand/`), and font files. No changes to the reader, server API, or CLI, apart from serving the new static files.
- **Lightweight impact:**
  - New dependencies: an icon library with Preact support, tree-shaken so only the icons used are bundled, and self-hosted font files (chosen in this change; open licenses only).
  - Budget: fonts and icons together at most 100 KB in the package. Choices that would exceed it need the developer's approval.
  - Background work: one OS color-scheme listener in the page. No server changes.
- Nothing is written into user projects; the color mode choice is stored in the browser.
