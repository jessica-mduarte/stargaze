## Why

Stargaze v1 ships as a GitHub release: a tarball installed with `npm install -g <url>`, which puts the `stargaze` command on the PATH. The package is not on the npm registry, and `npx openspec-stargaze ...` asks the registry first, so it fails with a 404 even when Stargaze is installed. Three places tell users or agents to run that form: the approval line `stargaze init` writes, the `connect` line the dashboard shows, and `connect`'s own help.

## What Changes

- The approval line `stargaze init` adds tells agents to run `stargaze approval wait ...`.
- The dashboard and `connect --help` show `! stargaze connect`.
- `stargaze request ...` keeps echoing the form it was started with (`npx openspec-stargaze` when run through npx, `stargaze` otherwise).
- The README installs from the release tarball; running from a clone uses `npm link` once, so `stargaze` is on the PATH there too. The approvals and actions guides show the new commands.
- The package version becomes 1.0.0.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agent-requests`: the connect line shown in the dashboard and typed in Claude Code is `! stargaze connect`.
- `artifact-approvals`: the instruction `stargaze init` adds names the `stargaze approval wait` command.

## Impact

- Code: `src/cli/init.ts`, `src/cli/connect.ts`, `web/src/components/requests.tsx` and their tests.
- Docs: `README.md`, `docs/actions.md`, `docs/approvals.md`.
- No new dependency, asset or background work.
