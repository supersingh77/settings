---
refs: src/core/media.ts, src/core/audio.ts, src/cli/media.ts, obs:output.recTracks, obs:output.track2Name, obs:output.track4Name
---

# Multi-track audio mix

> How an OBS recording with one track per source becomes a single balanced audio track, and what the `dev media` verbs do for it.

## The tracks

OBS writes every enabled audio track as its own stream in the recording, in OBS track order, and keeps the track names as stream titles. The index that `--track` takes is the position among the audio streams, not the OBS track number, so read the titles before mixing. `state list desktop --facet obs` shows which tracks were enabled.

Measure every track before mixing. A track can be empty: a device that dropped out leaves its track at the codec's noise floor, and a mic that is muted or covered leaves only low-frequency knocks where speech should be. Mix only the tracks that carry what the recording is about.

## The mix

`bun run dev media mix VIDEO [OUTPUT] --track <index>=<gain-db> --track <index>=<gain-db> [--offset <index>=<ms>] [--drift <index>=<ppm>]`

- The video stream is copied, so the picture never loses a generation; only the audio is re-encoded.
- `--track` is the gain applied to that stream before the sum.
- `--offset` shifts a stream in time. A negative value advances it, a positive value delays it.
- `--drift` changes a stream's speed in parts per million, which is how a device's clock error is cancelled.
- The sum ends in a limiter set at 0.7 in linear terms, about -3.1 dBFS. Its attack time lets short peaks past that, so a finished mix can sit above the setting. A stream that peaks above the setting is limited rather than clipped, and a stream recorded at full scale needs a cut or it spends the whole session against the limiter.

## Measure before mixing

Measure each stream on its own, with ffmpeg's ebur128 over the mapped stream:

```powershell
ffmpeg -hide_banner -v info -i FILE -map 0:a:1 -af 'ebur128=peak=true' -f null NUL
```

Two things decide the mix: how far the mics sit below each other while the user speaks, and how far the desktop audio sits below the voice. The desktop track is recorded hot and usually takes the biggest cut.

`dev media levels` does not carry these numbers. It reports the first progress line of the ebur128 scan instead of its summary, so its loudness columns hold the value the scan started at rather than the measurement. Its signal-to-noise column only means something for a recording that starts quiet.

## Finding the delay between two mics

The mics are not recorded at the same instant. A wireless headset captures the voice later than a wired one, and the gap drifts while the session runs. The gap differs per session and per device, so measure every recording.

- Cross-correlating the waveforms fails. OBS applies noise suppression per source, which changes the waveform without changing when the sound arrived.
- Correlating loudness envelopes works, but the score has to be centred: subtract the window mean before comparing, or the constant silence floor dominates the product and the peak collapses onto zero lag. Centred, the decibel and linear envelopes agree; linear amplitude avoids the floor problem entirely.
- ffmpeg's axcorrelate filter compares two streams at the same timestamp and slides over time, so it reports how well they agree and never how far apart they are. It cannot find the lag on its own.

Compare the two envelopes over sliding windows, find the lag in each window, and check whether the lag grows over the session. A growing lag is usually a clock difference between the devices: cancel the growth with `--drift`, then remove what is left with `--offset`.

Inside the mix the speed change comes first and the shift second, so measure the shift on the already-corrected track. A drift moves the stream as well, so a shift measured before the drift is not the shift the mix applies.

A silent track cannot be aligned at all: with no signal to correlate, the best lag wanders over the whole search range and the answer is noise. Check that both tracks carry voice before measuring.

Calibrate the measurement on a signal with a known lag before trusting it on a recording. Delay one track by a round amount, run the same procedure, and confirm the number comes back.

## Choosing the gains

- Put the wired mic where it reaches the target loudness on its own, then set the wireless mic to land near it, at most a few dB under. Two mics at similar levels add their voice coherently and their noise incoherently, so the pair is cleaner than either mic alone.
- Compare the two mics over the frames where the user is speaking, not over the whole file. The speaking frames are what the mix is judged on, and a mic that captures less of the session can read far quieter overall than it is in the speech.
- Keep the desktop audio well under the voice, and remember that the desktop track is recorded hot and clips in the source.
- Measure the finished mix, not the plan. The integrated loudness and true peak of the result are the only numbers that count.

## Appending a later segment

Record the missing part as its own file, mix it with the same recipe, and concatenate the two mixed files with `dev media join`. The join copies both streams, so nothing is re-encoded. The later segment needs its own delay measurement: a wireless mic does not keep the same lag in a new session, and how far it sits below the wired mic changes too.

Concatenating copies the audio of the later file unchanged, so both halves have to be balanced the same way already. The video of the joined file starts about 21 ms after its audio, because the AAC encoder's priming delay puts the audio of each mixed file that far ahead of the picture. The gap is the same in both halves and the audio crosses the splice in one small step, so the splice is not what moved the two apart.

## Cutting a part out

Mix the whole recording first and cut the mixed file afterwards, so the audio is re-encoded once and the video stays bit-exact. A lossless cut can only start on a keyframe, so the cut lands on the nearest keyframe at or before the requested time.

## Where the CLI falls short

- `media levels` reports the ebur128 progress line instead of its summary, so its loudness columns never carry a measurement.
- No verb measures the delay between two tracks. The procedure above is a script away.
- `media levels` and `media extract` take no `--track`, so a multi-track file can only be measured as its first stream.
- `media mix` takes the gains but cannot suggest them from the measured levels.
- `media join` does not check that its two inputs match before copying them, and does not report the video-to-audio offset the re-mux introduces.

## Related

- `bun run dev media levels <file|folder>` — level report per file
- [Multi-track mix worked examples](media-mix-worked-examples.md) — the measured recipes and their results
- [OBS Recording Setup](obs-recording-setup.md) — which sources land on which track
