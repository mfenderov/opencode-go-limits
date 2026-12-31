# opencode-go-limits

OpenCode plugin that shows OpenCode Go limits and available credits in the sidebar.

## Install

```sh
rm -rf ~/.config/opencode/plugins/go-limits
opencode plugin add github:mfenderov/opencode-go-limits#main
```

Requires OpenCode V2 and an active `opencode` connection. Verify with:

```sh
opencode plugin list | grep go-limits
```

Pinned release: `opencode plugin add github:mfenderov/opencode-go-limits#v0.1.0`

## Development

```sh
bun test
bun run build:dist
```
