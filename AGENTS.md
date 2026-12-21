# Repository rules

- Keep docs short, actionable, and tied to current behavior. Each fact lives in one place. Program output and configuration are the source of truth, so docs explain interpretation, risks and where output lives, and never mirror changing values, inventories, versions, byte counts or command/file maps. Remove stale guidance instead of preserving it as history; use Git history when old details are needed.
- No comments in code. Shebangs and required machine-readable metadata are allowed. Put user-facing instructions in concise docs.
- Prefer small, composable functions and explicit inputs/outputs. Use functional patterns where they clarify behavior; do not force pure-functional designs onto OS/package-manager side effects.
- Keep scripts idempotent where practical, fail clearly, and avoid hidden global state.
- Add automated checks for behavior that can be tested without modifying the host. Tests that touch the home folder set `DEV_HOME` to a temp directory, and never spawn real tools or use fixed ports. Do not run install, cleanup, reboot, or other host-mutating actions as tests.
- Run the smallest relevant checks after changes and report anything unavailable.
- Run `bun install` once, then `bun run verify` (check, test, typecheck including web) after any change under `src/`, `data/devices/`, `notes/`, `data/recipes/` or `data/fixtures/`. Start with `bun run dev describe --json`.
- On the Windows desktop, run those checks plus the read-only live `bun run dev drift`.
- Agent sessions run with `DEV_POLICY=agent`: host-changing verbs then run only with `--dry-run`. On the Fedora laptop run live verbs on the host: `flatpak-spawn --host --directory=$PWD --env=DEV_POLICY=agent $HOME/.bun/bin/bun src/cli/main.ts <verb>`. Host `sudo` needs a password.
- Phone capture uses the user-level `adb` at `~/.local/lib/platform-tools/adb` on the host; pass `--device phone-personal` or `--device phone-work`.
- The Windows laptop now runs the same `dev` flow as every other device; its old scripts live only in git history.

## Editing workflow

- Prefer `git diff`/`sed` to inspect the exact target before editing. Apply one small logical change at a time, then immediately inspect `git diff -- <path>` and run its narrow check.
- Use the patch tool for short, stable hunks. For structural rewrites or repeated mechanical changes, use a short script that asserts its expected input before writing; never use broad search/replace without checking the match count.
- Do not mix commands into a patch call or assume a failed call changed nothing: inspect file/status after any tool error.
- Before committing, review the full staged diff and status. Do not commit or alter unrelated pre-existing changes.
- Prefer read-only inventory scripts over manually maintained volatile facts.
