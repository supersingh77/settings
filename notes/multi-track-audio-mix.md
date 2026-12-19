---
refs: src/core/media.ts, src/core/audio.ts, src/core/media-align.ts, src/core/media-plan.ts, src/cli/media.ts, obs:output.recTracks, obs:output.track2Name, obs:output.track4Name
---

# Multi-track audio mix

> Balancing OBS recordings with one audio stream per source into a single mix.

## Workflow

1. **Plan:** `bun run dev media plan <file> [--target -18]` probes stream titles, measures each stream's `ebur128` loudness and true peak, aligns live mics with `alignEnvelopes`, and prints a ready-to-run `media mix` (or `media gain`) command.
2. **Mix:** `bun run dev media mix <video> [output] --track <index>=<gain-db> ... [--offset <index>=<ms>] [--drift <index>=<ppm>]` copies video losslessly and sums audio through `alimiter=limit=0.70` (~-3.1 dBFS).
3. **Verify:** `bun run dev media levels <output>` checks integrated loudness, range, and true peak (`tp`).

Use `bun run dev media align <file> --track <ref> --track <target>` to measure `--offset` and `--drift` directly between two streams.

## Rules of thumb

- **Stream indices:** `--track` uses the 0-based audio stream index, not the OBS track number.
- **Why envelope alignment:** OBS applies noise suppression per source, so waveform cross-correlation fails; centred RMS envelopes agree. Short recordings scatter, so `media align` only emits `--drift` when growth exceeds residual scatter.
- **Speaking frames vs integrated LUFS:** A noisy mic or a track with only a short burst can read hotter in integrated LUFS than it sounds over speech. Adjust the suggested gains after listening or measuring the output.
- **Limiter and summing:** Pulling all gains down by `X` dB on a mix sitting against the limiter reduces integrated loudness by less than `X` dB. Summing a continuous quiet bed lowers integrated loudness because the loudness gate keeps quieter blocks.
- **Appending and cutting:** Mix segments with the same recipe before `dev media join` (which reports the AAC priming video-to-audio offset). Mix the full file before `dev media trim` so audio is encoded once and video stays bit-exact.

## Related

- `bun run dev media levels <file|folder> [--track <index>]` — level report per file
- `bun run dev media align <file> --track <ref> --track <target>` — offset and drift between two streams
- `bun run dev media plan <file> [--target <LUFS>]` — measure all streams and suggest a mix command
- `bun run dev media trim <file> <start> [output] [--duration <time>]` — lossless video cut or filter-based audio cut
- [Media mix worked examples](media-mix-worked-examples.md) — canonical mix commands
- [OBS Recording Setup](obs-recording-setup.md) — which sources land on which track
