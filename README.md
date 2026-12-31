# opencode-go-limits

OpenCode V2 plugin. Shows OpenCode Go limits (`5h`, `Week`, `Month`) and available Console credits (`Credits $X.XX`) in the sidebar footer.

## Requirements

- OpenCode V2 (`opencode --version` shows `v2.x`)
- Active OpenCode connection: run `/connect` in the TUI, select OpenCode, and sign in

## Install

Latest stable (`latest` branch; auto-updates on startup and every 24 hours):

```sh
opencode plugin add github:mfenderov/opencode-go-limits#latest
```

If a local copy exists at `~/.config/opencode/plugins/go-limits` or `.opencode/plugins/go-limits`, remove it first. Both share plugin ID `go-limits`.

## Verify

```sh
opencode plugin list | grep go-limits
```

Expected row (version is the installed commit):

```text
go-limits             <commit>          github:mfenderov/opencode-go-limits#latest
```

The sidebar footer shows an `OpenCode Go Limits` block. The `Credits $X.XX` row appears only with an active OpenCode connection and a valid Console balance.

## Channels and updates

Pinned release (fixed, no auto-update):

```sh
opencode plugin add github:mfenderov/opencode-go-limits#v0.2.3
```

Development branch (auto-updates, may break):

```sh
opencode plugin add github:mfenderov/opencode-go-limits#main
```

```sh
opencode plugin check
opencode plugin update
opencode plugin remove github:mfenderov/opencode-go-limits#latest
```

## Troubleshooting

- No `OpenCode Go Limits` block: run `opencode plugin list`. Check `~/.local/share/opencode/log/opencode.log` for `[go-limits]` warnings. Remove any local copy with the same plugin ID.
- Meters show but no `Credits` row: credits are hidden when no active OpenCode connection exists, the credential is external or lacks metadata, Console returns 401/403, or the response has no valid balance. Run `/connect`, select OpenCode, and sign in again.
- Credits stop updating: the plugin keeps the last value on fetch errors. Check the log for `[go-limits] could not load credits`.

## Development

Requires Bun 1.5.0. Source is exported directly; there is no build step. The published plugin has zero dependencies; dev tooling lives in `dev/`.

```sh
bun run setup:dev
bun run typecheck
bun test
```

## License

MIT
