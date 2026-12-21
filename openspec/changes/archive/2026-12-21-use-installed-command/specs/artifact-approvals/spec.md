## MODIFIED Requirements

### Requirement: Optional agent setup
`stargaze init` SHALL add a short, clearly marked approval-gate instruction to `openspec/config.yaml` (for apply-time guidance) after showing the exact text it will add, and SHALL be idempotent. The instruction SHALL tell the agent to run `stargaze approval wait <change>`, the installed command, not an npx form that needs the npm registry. The dashboard and approvals SHALL work fully without running `init`.

#### Scenario: First init
- **WHEN** the user runs `stargaze init` in a project without the Stargaze instruction and confirms
- **THEN** the instruction is added to `openspec/config.yaml`, other content of that file is preserved, and the file still parses as valid YAML

#### Scenario: Repeated init
- **WHEN** the user runs `stargaze init` again
- **THEN** the command reports that the instruction is already present and changes nothing

#### Scenario: Non-interactive init
- **WHEN** the user runs `stargaze init --yes`
- **THEN** the instruction is added without a confirmation prompt

#### Scenario: Instruction names the installed command
- **WHEN** the user runs `stargaze init` and confirms
- **THEN** the added instruction contains `stargaze approval wait <change> --timeout 90s` and does not contain `npx`
