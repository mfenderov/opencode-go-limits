# opencode-go-limits

OpenCode plugin that shows OpenCode Go allowance meters and available Console credits in the sidebar footer.

## Install

Latest `main` (recommended):

```sh
opencode plugin add github:mfenderov/opencode-go-limits#main
```

Pinned release:

```sh
opencode plugin add github:mfenderov/opencode-go-limits#v0.1.0
```

OpenCode checks branch installs at startup and every 24 hours, installs newer commits, and reloads the plugin.

Requires OpenCode V2 and an active `opencode` integration connection. Remove any local copy from `~/.config/opencode/plugins/go-limits` when using this package.

## Behavior

- Shows the OpenCode Go 5h, Week, and Month allowance meters.
- Shows available Console credits as `Credits $X.XX`.
- Refreshes on mount, every 60 seconds, and after each turn.
- Keeps the last value on fetch failure and logs the first warning.
- Credentials stay on the OpenCode server; the TUI receives only numeric credit values.

## Development

```sh
bun test
bun run build:dist
```

Build output is committed in `dist/` so installs from Git need no build step.
