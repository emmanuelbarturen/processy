# Agent instructions

Follow [CONTRIBUTING.md](CONTRIBUTING.md) for repository changes and [REVIEWING.md](REVIEWING.md) for reviews.

## PR preparation

Before requesting final review, follow the scoped [PR improvement check](CONTRIBUTING.md#pr-improvement-check) using the project Skills when applicable.

## Test selection

Run `pnpm test`: the whole suite takes about a minute. In the edit loop, `pnpm run test:focus test/<name>.test.mjs` runs only the files you name. Run `pnpm run test:full` before integration; it adds the generated-output checks.

Keep the suite small. Add a test only for a real failure, in the least expensive file that can reproduce it.

## Live Archify installations

Install, update, reinstall, or remove a live Archify installation only when the user explicitly requests that action. Repository editing, testing, reviewing, publishing, or syncing does not authorize installation. This applies to Skills CLI, manual ZIP copies, and DSH plugins. Reuse authorization already given for the same action and scope; ask only for unresolved decisions.

- Keep the source, Skill/package, target agents, and global/project scope within the request. Avoid bulk operations or force flags that expand that scope. An update notification is informational.
- Before a Skills CLI install, discover the selected source with `npx -y skills add <source> --list --full-depth` (default source: `emmanuelbarturen/processy`). Expect exactly `processy` and `archify-pr` from the canonical remote source (`emmanuelbarturen/processy`); the core Skill lives in the `archify/` folder but installs as `processy`. A core-only ZIP or an explicitly requested durable local source may contain only `processy`. Inspect the checkout for local sources. Stop on failed or ambiguous discovery.
- Use the canonical remote source by default. Use a local source only when requested, from a durable checkout; live symlinks must not point into temporary directories or disposable worktrees.
- Preserve unrelated files and existing unmanaged destinations. Report a destination conflict before replacing it unless that exact replacement is already explicitly authorized; use the installer's documented conflict handling within the approved scope.
- Report the action, source, targets, and result, including skipped or failed destinations. A partial installation is not a complete success.
