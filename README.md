# opencode-go-limits

OpenCode plugin that shows OpenCode Go limits and available credits in the sidebar.

## Install

Latest stable:

```sh
rm -rf ~/.config/opencode/plugins/go-limits
opencode plugin add github:mfenderov/opencode-go-limits#latest
```

Requires OpenCode V2 and an active `opencode` connection. Verify with:

```sh
opencode plugin list | grep go-limits
```

Pinned release: `opencode plugin add github:mfenderov/opencode-go-limits#v0.1.2`

Development branch: `github:mfenderov/opencode-go-limits#main`

## Development

```sh
bun test
bun run build:dist
```
