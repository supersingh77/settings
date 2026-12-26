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

## Dead desktop, two mics, no drift

A camera-and-mic recording still carries a desktop track that recorded nothing, and the wireless mic can sit far below the wired one. With no clear clock trend the offset alone is enough:

```powershell
bun run dev media mix "input.mkv" "output.mp4" --track 1=-3.8 --track 2=16.8 --offset 2=-49.4
```

Measured on `2026-12-25 21-05-44.mkv`: −17.8 LUFS, −2.7 dBFS true peak, video bit-exact.

Planning the same file at a louder target shifts both gains by the same amount and leaves the measured offset alone:

```powershell
bun run dev media mix "input.mkv" "output-loud.mp4" --track 1=1.3 --track 2=21.9 --offset 2=-49.4
```

Measured on `2026-12-25 21-05-44.mkv`: −13.9 LUFS, −2.6 dBFS true peak, video bit-exact.

## Gameplay: game audio forward, commentary under

A game session with little talking has the desktop track as its content and the mics as commentary, which is the opposite of what the planner assumes. Set the gains by hand: keep the game near its natural level and ride the mics underneath it.

```powershell
bun run dev media mix "input.mkv" "output.mp4" --track 0=-1.5 --track 1=1 --track 2=13.2 --offset 2=-28.8
```

Measured on `2026-12-26 05-28-09.mkv`: −16.7 LUFS, −0.9 dBFS true peak, video bit-exact.

When the player talks over the game, the voice leads and the game sits under it, and the voice's own peaks cap how loud the mix can go:

```powershell
bun run dev media mix "input.mkv" "output.mp4" --track 0=7.5 --track 1=2.5
```

Measured on `2026-12-26 07-38-12.mkv`: −18.3 LUFS, −3.0 dBFS true peak, video bit-exact.

## Single live mic

When only one track carries audio, `dev media plan` suggests `dev media gain` (or `dev media normalize`). Level the one track and keep the picture:

```powershell
bun run dev media gain "input.mkv" 1 "output.mp4" --track 1
```

Measured on `2026-12-26 06-00-39.mkv`: −14.0 LUFS, −4.5 dBFS true peak, video bit-exact.

To force a mix container anyway, pair it with a silent track at `0`:

```powershell
bun run dev media mix "input.mkv" "output.mp4" --track 1=-1.7 --track 0=0
```

## Gameplay with a third mic that only holds hiss

The planner mixes every track it finds. When the third mic only carries its own noise floor and the exclamations already sit on the wired mic, leave that track out instead of boosting it:

```powershell
bun run dev media mix "input.mkv" "output.mp4" --track 0=-1.5 --track 1=1
```

Measured on `2026-12-26 08-00-41.mkv`: −18.4 LUFS, −3.0 dBFS true peak, video bit-exact.
