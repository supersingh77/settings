---
refs: src/core/media.ts, src/core/media-plan.ts, src/cli/media.ts
---

# Media mix worked examples

> Canonical OBS mix patterns; older session logs live in Git history.

Start any recording with `bun run dev media plan <file>` to measure every stream, detect silent tracks, align mics, and print the suggested `media mix` (or `media gain`) command. Measure the output with `bun run dev media levels <output>` afterwards.

## Two mics and desktop

Desktop audio is recorded hot and cut well below the voice; the wireless mic is aligned to the wired mic:

```powershell
bun run dev media mix "input.mkv" "output.mp4" --track 0=-16.6 --track 1=-1.5 --track 2=7.7 --offset 2=-62 --drift 2=5
```

## Dead desktop and drifting wireless mic

Skip the silent desktop stream and apply the measured offset and clock drift to the wireless track:

```powershell
bun run dev media mix "input.mkv" "output.mp4" --track 1=0.3 --track 2=16.3 --offset 2=-46.3 --drift 2=12
```

## Single live mic

When only one track carries audio, `dev media plan` suggests `dev media gain` (or `dev media normalize`). To force a mix container anyway, pair it with a silent track at `0`:

```powershell
bun run dev media mix "input.mkv" "output.mp4" --track 1=-1.7 --track 0=0
```
