## 1. Commands

- [x] 1.1 Make the approval line `stargaze init` writes, the dashboard's connect line, and `connect`'s help and comments use `stargaze ...` instead of `npx openspec-stargaze ...`; verify unit and component tests for each text, and that `init` still reports an existing `[stargaze]` line as present
- [x] 1.2 Update `docs/actions.md`, `docs/approvals.md` and the README: install from the release tarball, or from a clone with `npm link`; verify the docs tests

## 2. Release check

- [x] 2.1 Set the package version to 1.0.0; verify lint, tests, build, size and smoke pass
- [x] 2.2 Pack the tarball, install it globally into a separate npm prefix, and verify `stargaze --version`, the dashboard on a copy of a project, `stargaze init --yes` writing the new line, and `stargaze approval wait` running from the PATH
