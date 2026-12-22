# dashboard-appearance Specification

## Purpose

Defines how the Stargaze dashboard looks and how users move around it: color modes, readable and consistent state presentation, brand identity, typography, navigation, and layout, without loading anything from outside the local server.

## Requirements

### Requirement: Light and dark color modes
The dashboard SHALL offer a light and a dark color mode and SHALL, by default, follow the operating system's color-scheme setting, switching when that setting changes while the page is open.

#### Scenario: OS in dark mode
- **WHEN** the operating system uses a dark color scheme and the user has made no choice
- **THEN** the dashboard opens in dark mode

#### Scenario: OS setting changes
- **WHEN** the operating system switches from light to dark while the dashboard is open and the user has made no choice
- **THEN** the dashboard switches to dark mode without a reload

### Requirement: Manual color mode choice
The user SHALL be able to switch between Light and Dark with one control on every page. Until the user switches, the operating system setting applies. The choice SHALL be remembered by the browser for the same dashboard address and SHALL NOT be written into the project.

#### Scenario: Prefer dark on a light OS
- **WHEN** the user chooses Dark while the operating system uses light, then closes and reopens the dashboard at the same address
- **THEN** the dashboard opens in dark mode

#### Scenario: Switch from any page
- **WHEN** the dashboard is in light mode and the user activates the color mode control
- **THEN** the page switches to dark mode without a reload, and the control then offers Light

#### Scenario: No flash of the wrong mode
- **WHEN** the dashboard loads with Dark chosen
- **THEN** the page is never shown in light mode while loading

### Requirement: Readable contrast in both modes
In both color modes, body text SHALL have a contrast ratio of at least 4.5:1 against its background, and large text, icons, and control borders at least 3:1.

#### Scenario: Contrast check
- **WHEN** every text and background color pair defined by the theme is checked in light and in dark mode
- **THEN** every pair meets the required ratio

### Requirement: Consistent state presentation
Each state the dashboard shows (change phase, group member state, artifact status, delta operation, review state, log entry label) SHALL be presented with the same color, icon, and text label on every page, and SHALL never be conveyed by color alone.

#### Scenario: Same state on two pages
- **WHEN** the change `add-login` is in phase Applying
- **THEN** its phase badge has the same color, icon, and label on the home page and on its change page

#### Scenario: Without color
- **WHEN** the dashboard is viewed in grayscale
- **THEN** every state can still be told apart by its icon and label

### Requirement: Brand identity
Every page SHALL show the Stargaze logo in the navigation header, the browser tab SHALL show the Stargaze favicon, and the tab title SHALL be `<project name> · Stargaze`. The logo SHALL be legible in both color modes.

#### Scenario: Tab title
- **WHEN** the dashboard is open for a project folder named `my-app`
- **THEN** the browser tab shows the Stargaze favicon and the title `my-app · Stargaze`

### Requirement: Typography
The dashboard SHALL use one font family for text and one monospace font family for code blocks, file paths, task ids, and commands.

#### Scenario: File path in a document page
- **WHEN** the document page shows the path `openspec/changes/add-login/tasks.md`
- **THEN** the path is shown in the monospace font

### Requirement: Self-contained assets
All fonts, icons, and images SHALL be served by the local Stargaze server; the dashboard SHALL NOT request any resource from another host.

#### Scenario: Offline machine
- **WHEN** the dashboard is opened on a machine with no network connection
- **THEN** every page shows its fonts, icons, and logo correctly

### Requirement: Persistent navigation
Every page SHALL show navigation to the home page, specs, history, logs, and the project page, with the current section marked. In wide windows the sections SHALL be in a sidebar that stays in view while the page scrolls. In windows narrower than 1024 px they SHALL be in a menu opened from the top bar.

#### Scenario: On the specs page
- **WHEN** the user opens the specs page
- **THEN** the navigation is visible and marks Specs as the current section

#### Scenario: On the project page
- **WHEN** the user opens the project page
- **THEN** the navigation marks Project as the current section

#### Scenario: Narrow window
- **WHEN** the window is 640 px wide and the user opens the menu and chooses History
- **THEN** the history page opens and the menu closes

### Requirement: Location breadcrumbs
Change pages and document pages SHALL show a breadcrumb trail (Home › change › document, or History › change › document when archived) in which each earlier level links back to its page.

#### Scenario: Back from a document
- **WHEN** the user is reading `design.md` of `add-login` and clicks `add-login` in the breadcrumb
- **THEN** the change page of `add-login` opens

### Requirement: Keyboard access
All navigation and interactive controls SHALL be reachable and usable with the keyboard alone, with a visible focus indicator in both color modes.

#### Scenario: Tab through the navigation
- **WHEN** the user presses Tab repeatedly from the top of the home page
- **THEN** focus moves through every navigation item and control in reading order, and the focused element is always visibly marked

### Requirement: Narrow windows
Every page SHALL remain usable without horizontal page scrolling at window widths down to 640 px, such as a dashboard placed beside an editor on a laptop screen; wide content such as code blocks and tables MAY scroll inside its own box.

#### Scenario: Dashboard beside the editor
- **WHEN** the browser window is 640 px wide and the user opens the change page
- **THEN** the navigation, task list, and links are all usable and the page itself does not scroll horizontally
