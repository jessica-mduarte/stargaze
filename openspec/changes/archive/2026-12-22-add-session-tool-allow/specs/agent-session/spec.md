# Spec Delta

## ADDED Requirements

### Requirement: Allow a tool for the session
For a Claude Code permission prompt about a tool, the dashboard SHALL offer "Allow, and always allow <tool> for this session" besides the agent's own choices, unless one of those already allows the whole tool for the session. Choosing it SHALL allow the call and ask the agent to allow that tool until the session ends, saving nothing to a settings file. It SHALL NOT be offered for agent questions or the plan-exit prompt.

#### Scenario: Trust PowerShell for the session
- **WHEN** Claude Code asks to run a PowerShell command and the user chooses "Allow, and always allow PowerShell for this session"
- **THEN** the command runs, and later PowerShell commands in that session run without a prompt

#### Scenario: Ends with the session
- **WHEN** the user chose that option, then stops the session and starts a new one
- **THEN** the first PowerShell command of the new session asks for permission again

#### Scenario: Nothing saved
- **WHEN** the user chooses "Allow, and always allow Bash for this session"
- **THEN** no settings file in the project or the user's home is created or changed

#### Scenario: Agent already offers it
- **WHEN** Claude Code's own suggestions already include always allowing PowerShell for the session
- **THEN** that choice is shown once, not twice

#### Scenario: Agent question
- **WHEN** Claude Code asks the user a question with options
- **THEN** no "allow for this session" choice is shown

#### Scenario: Other agents
- **WHEN** Codex or an ACP agent asks for permission
- **THEN** the dashboard shows the choices that agent offers, as before, with nothing added
