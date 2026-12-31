# Agent instructions

`opencode-go-limits` is an OpenCode V2 plugin. It shows OpenCode Go limits and available Console credits in the sidebar footer.

## Install (only when the user asks to install)

Requirements: OpenCode V2 (`opencode --version`), active OpenCode connection (`/connect` -> OpenCode).

1. If `~/.config/opencode/plugins/go-limits` or `.opencode/plugins/go-limits` exists, tell the user it conflicts with the package (same plugin ID `go-limits`). Remove it only after confirmation.
2. Install:
   ```sh
   opencode plugin add github:mfenderov/opencode-go-limits#latest
   ```
3. Verify:
   ```sh
   opencode plugin list | grep go-limits
   ```
   Expected specifier: `github:mfenderov/opencode-go-limits#latest`.

Use `#main` only if the user explicitly asks for the development branch. Pinned release: `#v0.2.3`. See `README.md` for channels, updates, and troubleshooting.

## Repository work

- Run `bun run setup:dev`, `bun run typecheck`, `bun test`.
- Keep the root `package.json` free of `dependencies`, `peerDependencies`, and `devDependencies`: OpenCode installs a git plugin's dependency tree into its cache. Dev tooling lives in `dev/package.json`.
- Export source entrypoints (`src/*.ts`, `src/tui.tsx`); do not add a compiled `dist/` bundle — OpenCode compiles TSX with the Solid transform at load time.
- Keep `src/` and `tests/` in sync; CI runs typecheck and tests.
- Release: bump `version` in `package.json` and the pinned tag in `README.md`, commit on `main`, then push tag `vX.Y.Z`. The Release workflow verifies, tests, creates the GitHub Release, and moves `latest`.
- Do not run destructive commands or install the plugin unless the user asks.
