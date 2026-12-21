## Context

v1 is released as a tarball on GitHub, not on the npm registry (decided by the user on 2026-12-21). `npm install -g <tarball url>` installs the `stargaze` bin. A test with the 1.0.0 tarball in a separate npm prefix showed `stargaze --version` working and `npx --no-install openspec-stargaze --version` failing with `404 Not Found - GET https://registry.npmjs.org/openspec-stargaze`: npm's exec resolves the package name on the registry before it looks at installed packages.

## Goals / Non-Goals

**Goals:** every command Stargaze shows or writes works for a release install and for a clone.

**Non-Goals:** publishing to npm; rewriting an approval line an older `init` already wrote (Stargaze has not been released before, so only the developer's own projects can hold one; the user edits it by hand).

## Decisions

- **Use the bin name, `stargaze`.** It is on the PATH after a global install, and after `npm link` in a clone. Alternatives: a full path to the installed script (differs per machine and OS) or keeping npx (needs the registry).
- **`request` keeps detecting npx.** It prints the command it was started with, which stays right if the package is ever published.
- **The `[stargaze]` marker is unchanged,** so `init` still recognizes its own line and stays idempotent.

## Risks / Trade-offs

- A user who runs Stargaze only as `node path/to/dist/cli/index.js` has no `stargaze` on the PATH, so the agent's approval command fails. The README tells clone users to run `npm link` once.
