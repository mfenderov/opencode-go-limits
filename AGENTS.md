# Agent instructions

This repository is the standalone OpenCode plugin `opencode-go-limits`. It shows OpenCode Go limits and available Console credits in the sidebar.

Install the latest stable release:

```sh
rm -rf ~/.config/opencode/plugins/go-limits
opencode plugin add github:mfenderov/opencode-go-limits#latest
```

Verify the install:

```sh
opencode plugin list | grep go-limits
```

Requirements: OpenCode V2 and an active `opencode` integration connection. Remove any local `~/.config/opencode/plugins/go-limits` copy first to avoid a duplicate plugin ID. Use `#main` only if the user explicitly asks for the development branch.
