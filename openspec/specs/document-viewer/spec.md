# document-viewer Specification

## Purpose

Lets the user read a change's planning documents and the project's specs as formatted pages in the browser, safely and always up to date.

## Requirements

### Requirement: Render planning documents
The dashboard SHALL render any markdown file inside an active or archived change folder and any main spec as formatted HTML, supporting GitHub-flavored markdown (headings, lists, task checkboxes, tables, code blocks, links).

#### Scenario: Open a design document
- **WHEN** the user opens `design.md` of `add-login`
- **THEN** the document is shown with formatted headings, tables, and code blocks

#### Scenario: Task checkboxes
- **WHEN** the user opens `tasks.md`
- **THEN** checkboxes are shown in their checked or unchecked state and cannot be toggled from the viewer

### Requirement: Document navigation
The document page SHALL list the change's documents (artifacts and delta specs) in schema order, and SHALL provide a table of contents built from the open document's headings.

#### Scenario: Jump to a section
- **WHEN** the user clicks "Decisions" in the table of contents of `design.md`
- **THEN** the page scrolls to the "Decisions" heading

### Requirement: Spec structure highlighting
When rendering a spec or delta spec, the viewer SHALL visually distinguish requirements, scenarios, and delta operation sections (ADDED, MODIFIED, REMOVED, RENAMED).

#### Scenario: Delta spec
- **WHEN** the user opens a delta spec with ADDED and REMOVED sections
- **THEN** each section is labeled and colored by operation and each requirement's scenarios are grouped under it

### Requirement: Safe rendering
The viewer SHALL NOT execute scripts or raw HTML contained in documents, and SHALL only serve files located inside the project's OpenSpec root, rejecting any path that resolves outside it.

#### Scenario: Script in markdown
- **WHEN** a document contains `<script>alert(1)</script>`
- **THEN** the content is shown as inert text and no script runs

#### Scenario: Path traversal
- **WHEN** a request asks for the document `../../secrets.env`
- **THEN** the server rejects the request and returns no file content

### Requirement: Live document refresh
An open document SHALL refresh automatically when its file changes on disk, keeping the user's scroll position when the document still has the heading they were reading.

#### Scenario: Agent edits the open document
- **WHEN** the agent rewrites `proposal.md` while the user is reading it
- **THEN** the page shows the new content without a manual reload

### Requirement: Raw view and copy path
The document page SHALL offer a toggle to view the raw markdown and an action to copy the file's path relative to the project.

#### Scenario: Copy path
- **WHEN** the user clicks "copy path" on `tasks.md` of `add-login`
- **THEN** `openspec/changes/add-login/tasks.md` is placed on the clipboard
