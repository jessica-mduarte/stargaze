# token-usage Specification

## Purpose

Lets users see how many tokens the agent used for their work, per turn, per session and per change, without opening a terminal, so the cost of working through the dashboard can be checked against the terminal.

## Requirements

### Requirement: Usage recorded per turn
When a turn of a dashboard session ends, Stargaze SHALL record the token use the agent reported for that turn (input, output, cache read, cache write), with the time, the agent, the session, and the request and change it came from. A turn about a change SHALL be recorded in that change's `.stargaze/usage.jsonl`; other turns in `openspec/.stargaze/usage.jsonl`. Money amounts SHALL NOT be recorded.

#### Scenario: Turn from an implement request
- **WHEN** a turn started by an implement request for `add-login` ends and Claude Code reports 12,000 input, 1,500 output and 40,000 cache read tokens
- **THEN** one line with those numbers, the session and request `#4` is appended to `openspec/changes/add-login/.stargaze/usage.jsonl`

#### Scenario: Typed message
- **WHEN** a turn started by a message the user typed ends
- **THEN** its usage is appended to `openspec/.stargaze/usage.jsonl` with no change

#### Scenario: Corrupt line
- **WHEN** one line of a `usage.jsonl` file is not valid JSON
- **THEN** every other line is still counted and the Usage view shows a warning about one unreadable entry

### Requirement: Usage the agent does not report
Stargaze SHALL NOT estimate token use. A turn whose agent reports no usage SHALL be recorded without numbers and shown as "not reported by this agent".

#### Scenario: ACP agent without usage
- **WHEN** a turn of an ACP agent ends and the agent sent no usage
- **THEN** the turn's usage reads "not reported by this agent" and adds nothing to any total

### Requirement: Usage in the conversation panel on request
The conversation panel header SHALL have a Usage switch, off by default, remembered by the browser for the same dashboard address. When on, each finished turn SHALL show its tokens and the header SHALL show the session's totals. When off, the panel SHALL show no usage. The panel SHALL never show money amounts.

#### Scenario: Turn on usage
- **WHEN** the user turns on Usage during a session with two finished turns
- **THEN** both turns show their input, output and cached tokens and the header shows the session totals, with no cost

#### Scenario: Default
- **WHEN** a user opens the panel for the first time
- **THEN** Usage is off and no token numbers are shown

### Requirement: Usage view on the Logs page
The Logs page SHALL offer a Usage view listing token totals per change and per session (turns, input, output, cached), newest first, filterable by change, including archived changes and turns without a change.

#### Scenario: Usage of a change
- **WHEN** the user opens the Usage view and filters by `add-login`
- **THEN** it shows `add-login`'s totals and each session that worked on it, with the number of turns

#### Scenario: Archived change
- **WHEN** `add-login` has been archived
- **THEN** its usage is still listed, marked as archived
