# Devvit Release Tools

Two small, dependency-free release guards for Devvit Web apps:

- `devvit-safe-playtest` always invokes the project-local Devvit CLI, checks
  authentication, opens login only when needed, works across operating systems,
  and forwards shutdown signals cleanly.
- `devvit-surface-check` catches configuration and build drift before upload:
  missing entrypoints, unwatched development builds, invalid `asUser` scopes,
  media permission mismatches, zoom blockers, missing local scripts, undeclared
  expanded entrypoints, missing production artifacts, and oversized clients.

They came out of the release loop for a Devvit Web hackathon project, where the
costly failures were mostly seams between otherwise-correct files.

## Install

Install directly from GitHub in an existing Devvit project:

```sh
npm install --save-dev github:Radek44/devvit-release-tools
```

Then add scripts to that project's `package.json`:

```json
{
  "scripts": {
    "playtest": "devvit-safe-playtest",
    "check:devvit": "devvit-surface-check",
    "verify": "npm run build && npm run check:devvit"
  }
}
```

Pass normal Devvit playtest arguments through unchanged:

```sh
npm run playtest -- your_test_subreddit
```

Run the release check after building:

```sh
npm run check:devvit
```

Projects with different source directories or client budgets can configure the
check without editing it:

```sh
devvit-surface-check \
  --client-src web/client \
  --server-src web/server \
  --budget-mb 10
```

Use `--allow-unbuilt` for a source-only check. The default is intentionally a
release check and requires the configured client and server build outputs.

## Scope

This is a static guard, not a replacement for testing the uploaded build in
Reddit's Devvit UI Simulator. Its source scan recognizes the common object-form
`submitComment`, `submitPost`, `media.upload`, and `expandedEntrypoint` calls;
unusual wrappers still deserve an explicit test.

The tools collect no telemetry, have no runtime dependencies, and never read or
print Devvit tokens.

## Development

```sh
npm test
npm run verify
```

Issues and small pull requests for additional high-signal release checks are
welcome. Please include a minimal fixture that fails before the change.

## License

BSD-3-Clause. The license retains attribution from the Devvit project where the
first versions of these helpers were developed.
