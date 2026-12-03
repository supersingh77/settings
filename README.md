# Personal configuration repository

One Bun/TypeScript tool, `dev`, tracks configuration and state for these machines. Run `bun install` once, then `bun run dev describe` for every verb, flag, device and lint rule; that output is the contract.

- `src/` — the CLI and the code behind the browser console
- `data/devices/` — per-device state (`state/*.jsonl`), device config and task lists
- `data/recipes/` — how to install things no package manager handles
- `data/fixtures/` — recorded command output and parsed golden files
- `notes/` — the knowledge code cannot derive; `bun run dev notes list` indexes it
- `mail/inbox/`, `mail/outbox/` — agent drop folders (contents local and gitignored)

## Workflow

- `drift` compares the live machine with the store and writes nothing.
- `capture` records live state; review the diff and commit it.
- `restore --dry-run` previews the changes that would make the machine match the store.
- `bun run build`, then `bun run web` serves the browser console at `http://127.0.0.1:4173`; `bun run web:dev` hot-reloads. It only calls verbs through `POST /api/run` and runs host-changing verbs only with `--dry-run`. Add a verb before adding a web feature.

## Mixing recording tracks

Preview a mix by selecting audio streams with zero-based audio indexes and gains in dB. Optional negative offsets advance a track; positive drift speeds it up to counter clock drift:

```powershell
bun run dev media mix recording.mkv mixed.mp4 --track 0=-5 --track 1=-3 --track 2=9 --offset 2=-62 --drift 2=5 --dry-run
```

Remove `--dry-run` to create the file. The video is copied unchanged; audio is combined, peak limited and encoded as AAC. Offsets and drift values are applied only when supplied; the command does not estimate them automatically.
