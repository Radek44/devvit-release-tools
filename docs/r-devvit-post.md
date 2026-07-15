# Draft r/Devvit post

Recommended flair: **Discussion**. The post is directly about the Developer
Platform and asks for useful feedback, while avoiding an app promotion. It also
stays within r/Devvit's once-per-week limit for sharing work in progress.

## Title

Two small Devvit Web release guards: safer playtest auth + surface validation

## Body

I pulled two scripts out of a Devvit Web hackathon project after discovering
that most of my release failures lived between otherwise-correct files:

- **`devvit-safe-playtest`** always uses the project's local Devvit CLI, checks
  `whoami`, opens login only when needed, handles Windows/macOS/Linux executable
  paths, and forwards Ctrl-C cleanly to the watcher.
- **`devvit-surface-check`** compares `devvit.json`, package scripts, source
  entrypoints, permissions, and built artifacts. It catches stale entrypoints,
  unwatched dev builds, missing `SUBMIT_COMMENT`/`SUBMIT_POST` scopes, media
  permission mismatches, browser-zoom blockers, missing local scripts,
  undeclared expanded entrypoints, and client bundle overruns.

Repo: https://github.com/Radek44/devvit-release-tools

Install it straight from GitHub:

```sh
npm install --save-dev github:Radek44/devvit-release-tools
```

```json
{
  "scripts": {
    "playtest": "devvit-safe-playtest",
    "check:devvit": "devvit-surface-check",
    "verify": "npm run build && npm run check:devvit"
  }
}
```

It has zero runtime dependencies, no telemetry, fixture tests, and a
BSD-3-Clause license. It is intentionally a static release guard, not a
replacement for checking the uploaded build in the Devvit UI Simulator.

I would especially value examples of other high-signal Devvit release seams
that can be detected without locking the tool to one frontend framework.
