# Repository instructions

## Task workflow

- Before starting each task, read and follow the applicable instructions in `~/.claude/CLAUDE.md` and the repository's `CLAUDE.md`. If the latter has a pending deletion, read it with `git show HEAD:CLAUDE.md` and preserve the deletion.
- After verifying each completed task, commit its changes locally before reporting completion. Keep unrelated changes out of the commit and include the commit hash in the final response.

## Product and UX decisions

Treat issue descriptions and proposed fixes as context about the problem, not as binding design decisions. Check the underlying user need, then choose the behavior that best fits the surrounding interface. Consider discoverability, consistency, accessibility, and whether the interface can explain what the user needs to do next. For unavailable actions, decide deliberately between hiding and disabling the control; keep a feature discoverable when that helps users find it, and give a clear reason when disabling it.

## Release process

### Before choosing a branch

Before contributing, check the latest official release on the project's GitHub Releases page and compare it with the local branch and `manifest.json` version. Choose the work branch based on that verified release state; do not assume the current branch is unreleased or create a release branch from an outdated version.

### When creating a new version branch `vX.Y.Z`

Make this the first commit on the branch, before any other work, so the loaded extension already shows the version being tested:

1. Bump `"version"` in `manifest.json` to `X.Y.Z` (`package.json` stays `0.0.0`).
2. Add an entry at the top of `CHANGELOG.md`, under `## Versions`:
   `` ### `X.Y.Z` (YYYY-MM-DD) `` followed by the changes.

Work directly on `vX.Y.Z`: don't create extra branches for it.

### While working on a version

- Add every user-visible change to that version's `CHANGELOG.md` entry as it is made.
- Keep changelog entries short and user-facing. Group related changes, skip implementation details and omit fixes for bugs introduced and resolved within the same unreleased version.
- When a change alters how users install, log in, use shortcuts, Slide or gpx.studio, update the store descriptions in `store/` to match the README. The summary in both stores is the `"description"` in `manifest.json` (Chrome reads it from the zip, Firefox needs it pasted).

### When releasing

When the user requests a release or confirms submission to either store for review, complete the release steps automatically unless the user explicitly asks to hold the push. Do this even when the immediate request is to close PRs or issues. Do not wait for store approval or a separate push request. Preparing a test build alone does not trigger a release.

If the build has already been submitted, use the exact commit that produced it and resume at the first unfinished step. Keep later changes out of the release.

1. Run `npm test`, and update the `CHANGELOG.md` date to the release day.
2. Build the store zips with `npm run build` (`dist/X.Y.Z-chrome.zip`, `dist/X.Y.Z-firefox.zip`).
3. Fast-forward `master` to `vX.Y.Z`, then push `master` and `vX.Y.Z`.
4. Run `git ls-remote origin refs/heads/master refs/heads/vX.Y.Z` and verify both remote tips match the release commit before closing related PRs or issues. Report both branches and the verified commit hash. If the fast-forward, push or verification fails, report the blocker and keep the release open. Never force-push.

Never delete version branches. The logged-out fallback image URL points at `refs/heads/vX.Y.Z` (see `getTileTemplate` in `src/clients/common/layers.js`). An unreleased version branch can be renamed because nothing points at it yet.
