---
refs: src/core/media.ts, src/core/audio.ts, src/core/media-align.ts, src/core/media-balance.ts, src/core/media-plan.ts, src/cli/media.ts, obs:output.recTracks, obs:output.track2Name, obs:output.track4Name
---

# Multi-track audio mix

> Balancing OBS recordings with one audio stream per source into a single mix.

## Workflow

1. **Plan:** `bun run dev media plan <file> [--target -18]` probes stream titles, measures each stream's `ebur128` loudness and true peak, aligns live mics, renders a trial sum, shifts every gain by the same amount until that trial lands on the target, and prints a ready-to-run `media mix` (or `media gain`) command.
2. **Mix:** `bun run dev media mix <video> [output] --track <index>=<gain-db> ... [--offset <index>=<ms>] [--drift <index>=<ppm>]` copies video losslessly and sums audio through `alimiter=limit=0.70` (~-3.1 dBFS).
3. **Verify:** `bun run dev media levels <output>` checks integrated loudness, range, and true peak (`tp`).

Use `bun run dev media align <file> --track <ref> --track <target>` to measure `--offset` and `--drift` directly between two streams. It renders the target through the mix's own filter chain, measures the lag left over at the start of the file, and reports an offset that lands flush, with that leftover as `residual`.

## Rules of thumb

- **Stream indices:** `--track` uses the 0-based audio stream index, not the OBS track number.
- **Why envelope alignment:** OBS applies noise suppression per source, so waveform cross-correlation fails; centred RMS envelopes agree.
- **Measure a wide band:** A narrow band follows the voice's pitch pulses, and those can sit several milliseconds away from the broadband delay that comb filtering follows. `media align` measures a wider band than the loudness tools need.
- **Drift needs a clear trend:** A wandering lag is noise, not a clock error. `media align` emits `--drift` only when the fitted trend outruns the scatter and stands clear of its own error, so short recordings keep no drift.
- **Speaking frames vs integrated LUFS:** A noisy mic or a track with only a short burst can read hotter in integrated LUFS than it sounds over speech. `media plan` therefore compares a second mic with the first over the first mic's speaking frames, and still adjusts the suggested gains after listening or measuring the output.
- **Aligned offsets need the chain:** The raw correlation lag is not the offset that lands flush, because `atempo` and `atrim` shift the audio before it is summed. `media align` re-measures the target through the same chain and corrects the offset it reports, so prefer it over hand arithmetic. Both the offset and the leftover are anchored at the start of the file, because that is where the trim is applied.
- **Limiter and summing:** Pulling all gains down by `X` dB on a mix sitting against the limiter reduces integrated loudness by less than `X` dB. Summing a continuous quiet bed lowers integrated loudness because the loudness gate keeps quieter blocks.
- **Appending and cutting:** Mix segments with the same recipe before `dev media join` (which reports the AAC priming video-to-audio offset). Mix the full file before `dev media trim` so audio is encoded once and video stays bit-exact.
- **A live-measuring track can still be empty:** one stray system sound is enough to push a silent track off the silence floor, so the planner treats it as content. Profile the track before mixing it in; a single transient that lands during a pause in the performance is not part of the recording.
- **Gameplay inverts the hierarchy:** the planner puts desktop audio under the voice, which is right for talk-over-game and wrong for a game recording. When the desktop track is the content, keep it near its natural level (its source often sits at digital full scale, so trim it for headroom) and ride the mics underneath it.
- **A quiet extra mic is worse than none:** a track that holds only its own noise floor turns into hiss once it is boosted enough to be heard, so drop it from the mix rather than raising it.
- **Source clipping stays clipped:** a track that already peaks at the ceiling in the recording cannot be un-clipped in post; trim it for headroom and accept the artefact.
- **Peaks cap the level:** a voice track whose own peaks already sit near the ceiling cannot be pushed much louder without the limiter squashing it, so the target follows the headroom rather than the wish.
- **Target for spoken content:** a talker who speaks softly lands below the target, so the balanced mix can measure quieter than the raw mic track. Plan a second mix at a platform target (−14 LUFS) when the video has to read louder, and let the limiter in the mix chain keep the true peak in bounds.

## Related

- `bun run dev media levels <file|folder> [--track <index>]` — level report per file
- `bun run dev media align <file> --track <ref> --track <target>` — offset and drift between two streams
- `bun run dev media plan <file> [--target <LUFS>]` — measure all streams and suggest a mix command
- `bun run dev media trim <file> <start> [output] [--duration <time>]` — lossless video cut or filter-based audio cut
- [Media mix worked examples](media-mix-worked-examples.md) — canonical mix commands
- [OBS Recording Setup](obs-recording-setup.md) — which sources land on which track
