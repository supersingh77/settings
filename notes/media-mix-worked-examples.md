---
refs: notes/multi-track-audio-mix.md, src/core/media.ts, src/cli/media.ts, obs:output.recTracks
---

# Media mix worked examples

> Measured recipes for the OBS recordings, so the next session does not start from scratch. The method behind them is in [Multi-track audio mix](multi-track-audio-mix.md).

## The measurement recipe

Both mic tracks go to mono at 4 kHz, which is enough for envelope timing and keeps the analysis small:

```powershell
ffmpeg -hide_banner -v error -y -i FILE -map 0:a:1 -ac 1 -ar 4000 -c:a pcm_s16le KREO.wav
ffmpeg -hide_banner -v error -y -i FILE -map 0:a:2 -ac 1 -ar 4000 -c:a pcm_s16le RAZER.wav
```

The analysis that follows, in the order that matters:

1. Build an amplitude envelope per track: a 10 ms frame, stepping 10 samples, so the time resolution is a quarter of a frame.
2. Slide a window over both envelopes and take the lag that maximises the centred correlation. Centre it: subtract the window mean, or the silence floor decides the peak.
3. Fit lag(t) = intercept + slope x t over the windows. A slope in milliseconds per second is the clock error in parts per million.
4. Apply the candidate speed change, then re-measure the lag, and take the remaining constant as the shift.

Step 4 is not optional. The speed change moves the stream, so the shift measured before the drift is not the shift the mix applies.

Check the procedure against a known lag before trusting it on a recording. Delaying a track by a round amount and running the same steps should return that amount. On the December recording a 137 ms delay came back as 137.5 ms, within half of the envelope's 2.5 ms step. Correlating the raw waveforms of the two real mics instead returned a correlation of 0.09, so the waveform cannot be used.

## The recordings

Every table below is measured with ebur128 over the mapped stream of the source file.

## Example one: the long recording with a drifting wireless mic

The 30 minute recording has a desktop track recorded at full scale, a wired mic and a wireless headset mic that trails it.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -15.9 LUFS | 0.0 dBFS |
| wired mic | -15.3 LUFS | -5.1 dBFS |
| wireless mic | -30.2 LUFS | -0.5 dBFS |

The wireless mic lags the wired one by 37.5 ms at the start of the recording and 55 ms at the end, so the gap grows during the session. The fit gives 8.8 ppm of clock error. After correcting that speed error the remaining lag is 27.3 ms, and after trimming it the residual is 2.3 ms.

The desktop track is recorded at full scale and clips in the source, so it takes the biggest cut. The wireless mic is a long way under the wired one, so it needs a large lift. Measured over the frames where the wired mic is actually speaking, the wired mic sits at -16.9 dB and the wireless one at -32.8 dB, so the gap is 15.9 dB. The two gains differ by 16.2 dB, so the wireless mic lands at -22.1 dB and the wired one at -22.4 dB: the pair ends up level with each other rather than one dominating.

Compare the mics over the speaking frames rather than over the whole file. Here the two figures agree closely, but the speaking frames are what the mix is judged on.

```powershell
bun run dev media mix "Z:\recordings\2026-12-04 21-21-58.mkv" "Z:\recordings\2026-12-04 21-21-58 - balanced audio mix.mp4" --track 0=-10 --track 1=-5.5 --track 2=10.7 --offset 2=-27.9 --drift 2=8
```

The finished mix measures -18.0 LUFS integrated, 5.7 LU range and -2.6 dBFS true peak. The video stream is bit-exact against the source.

## Example two: the same session re-shot

The missing section was recorded again, so it is a separate file and gets its own measurement. The wireless mic trails the wired one by 40 ms at the start and 47.5 ms at the end, over a recording short enough that the drift barely shows.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -16.6 LUFS | -0.1 dBFS |
| wired mic | -15.2 LUFS | -5.1 dBFS |
| wireless mic | -36.2 LUFS | -17.1 dBFS |

The wireless mic sits further under the wired one than it did in the first recording, so it takes more lift, and the shift is larger because the lag is larger.

```powershell
bun run dev media mix "Z:\recordings\2026-12-04 22-02-02.mkv" "Z:\recordings\2026-12-04 22-02-02 - balanced audio mix.mp4" --track 0=-10 --track 1=-5.5 --track 2=15 --offset 2=-42.5
```

The result is -18.6 LUFS, 6.6 LU range and -3.0 dBFS true peak.

## Example three: a large drift

This recording has the worst clock error of the set. The wireless mic lags by 102.5 ms at the start and 132.5 ms at the end, which fits 115.9 ppm. Correcting the speed error leaves a constant lag of 94.6 ms, and trimming that leaves a residual of 0.9 ms.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -14.1 LUFS | -0.4 dBFS |
| wired mic | -16.9 LUFS | -5.6 dBFS |
| wireless mic | -35.7 LUFS | -13.9 dBFS |

The desktop track is loud enough on its own that it needs a deep cut, and the wireless mic needs the most lift because it is the quietest. It still ends up about 4.6 dB under the wired mic, closer to it than in the first two recordings.

```powershell
bun run dev media mix "Z:\recordings\2026-12-06 02-13-32.mkv" "Z:\recordings\2026-12-06 02-13-32 - balanced audio mix.mp4" --track 0=-12.1 --track 1=-2.4 --track 2=13.4 --offset 2=-95.2 --drift 2=120
```

The result is -17.8 LUFS, 7.0 LU range and -2.5 dBFS true peak, with the video bit-exact against the source.

## Example four: two recordings with a dead track

In these two recordings the wireless headset track carries no voice at all. It reads -70.0 LUFS integrated with a true peak near the codec floor, and a plain level measurement puts every frame at the noise floor. There is nothing to align and nothing to mix.

In the second one the desktop track clips in the source, and the wired mic holds only low-frequency knocks: the band below 300 Hz reads 13 dB above the speech band, which is what a knock on a desk sounds like and not speech.

| Recording | Track | Integrated | True peak |
|---|---|---:|---:|
| the one minute take | desktop | -21.6 LUFS | -9.6 dBFS |
| the one minute take | wired mic | -14.2 LUFS | -4.9 dBFS |
| the one minute take | wireless mic | -70.0 LUFS | -78.2 dBFS |
| the ten minute take | desktop | -11.2 LUFS | 0.9 dBFS |
| the ten minute take | wired mic | -22.2 LUFS | -5.6 dBFS |
| the ten minute take | wireless mic | -70.0 LUFS | -77.6 dBFS |

A dead track does not have to be named at all. The mixer sums the tracks it is given, so naming only the live ones is enough, and the video stays bit-exact either way. These mixes named all three with a zero gain for the dead one, which measures the same as leaving it out.

```powershell
bun run dev media mix "Z:\recordings\2026-12-06 22-15-24.mkv" "Z:\recordings\2026-12-06 22-15-24 - balanced audio mix.mp4" --track 0=-5.2 --track 1=-3.0 --track 2=0
bun run dev media mix "Z:\recordings\2026-12-07 05-13-24.mkv" "Z:\recordings\2026-12-07 05-13-24 - balanced audio mix.mp4" --track 0=-6.7 --track 1=1.9 --track 2=0
```

The one minute take lands on -18.0 LUFS with an 11.1 LU range and -6.1 dBFS true peak. The ten minute take lands on -18.0 LUFS with a 22.0 LU range and -3.0 dBFS true peak; its range is wide because the desktop track is the only thing carrying the recording and it is very dynamic.

## Example five: one live mic and a quiet desktop track

This recording runs close to an hour. The wireless headset track is dead again, so there is no second voice to align against: with one live mic there is nothing to correlate, and the mix needs neither an offset nor a drift.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -22.7 LUFS | -10.9 dBFS |
| wired mic | -16.6 LUFS | -4.8 dBFS |
| wireless mic | -70.0 LUFS | -inf dBFS |

The desktop track is recorded quiet here instead of hot, so it starts 6.1 LU under the mic rather than over it. That is the relationship the other examples end up with, so the same shape of mix applies: the mic carries the loudness and the desktop track lands about 9 dB under the voice. The desktop track also fills the gaps, which narrows the range from the 17.1 LU of the mic alone to 12.7 LU.

```powershell
bun run dev media mix "Z:\recordings\2026-12-08 02-26-13.mkv" "Z:\recordings\2026-12-08 02-26-13 - balanced audio mix.mp4" --track 0=-2.7 --track 1=0.2
```

The result is -18.0 LUFS integrated, 12.7 LU range and -1.6 dBFS true peak, with the video stream bit-exact against the source.

The first attempt gave the mic -1.9 dB and the desktop -4.8 dB, the pair the per-track measurements suggest, and it measured -20.1 LUFS. Summing a quiet track into a mix lowers the integrated loudness of the result, so the gains have to be corrected against the measured mix rather than predicted from the tracks. The pair above is the corrected one.

## Example six: a drifting wireless mic and a hot desktop track

All three tracks are live in this one. The desktop track is recorded hot again and clips in the source, and the wireless headset mic trails the wired one by a gap that grows over the session.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -14.1 LUFS | -1.6 dBFS |
| wired mic | -17.4 LUFS | -5.5 dBFS |
| wireless mic | -32.5 LUFS | -5.6 dBFS |

The wireless mic lags the wired one by 50 ms at the start and 62.5 ms at the end, which fits 19.9 ppm of clock error. Correcting that speed error leaves a constant lag of 58.1 ms.

That number is not the offset the mixer applies. ffmpeg's atempo moves the stream 6.2 ms further than the arithmetic predicts, so the shift measured on the corrected track still leaves the wireless mic running ahead of the wired one. Measuring the residual against the real filter chain gives 51.9 ms as the offset that lands flush, and a sweep confirms it: 58.1 ms leaves the wireless mic 6.2 ms ahead, 51.9 ms leaves it flush, and 49.0 ms leaves it 2.9 ms behind.

Over the frames where the wired mic is speaking, the wired mic sits at -19.8 dB and the wireless one at -36.0 dB, a gap of 16.2 dB, and the desktop track sits at -18.2 dB, just above the voice. The wired mic carries the loudness, the wireless mic is lifted to land level with it, and the desktop track takes the biggest cut because it is the hot one.

```powershell
bun run dev media mix "Z:\recordings\2026-12-10 03-58-14.mkv" "Z:\recordings\2026-12-10 03-58-14 - balanced audio mix.mp4" --track 0=-15.3 --track 1=-3.0 --track 2=13.2 --offset 2=-51.9 --drift 2=19.9
```

The result is -17.9 LUFS integrated, 8.8 LU range and -2.7 dBFS true peak, with the video stream bit-exact against the source.

The first attempt gave the desktop -14.9 dB, the wired mic -2.6 dB and the wireless mic +13.6 dB with the 58.1 ms offset. It measured -17.6 LUFS, so the loudness was close, but the wireless mic sat 6.2 ms ahead of the wired one and the two voices comb against each other.

## Example seven: a quiet voice and a hot desktop track

This one is short and the voice is quiet in the source: the wired mic sits at -24.7 LUFS while the desktop track is recorded hot and clips in the source.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -19.8 LUFS | -0.3 dBFS |
| wired mic | -24.7 LUFS | -6.1 dBFS |
| wireless mic | -46.0 LUFS | -23.5 dBFS |

The wireless mic lags the wired one by about 75 ms and holds that lag. The per-window lag scatters over 25 ms on a recording this short, so the fitted clock error sits inside the scatter and no drift is applied. Over the frames where the wired mic is speaking, the wired mic sits at -26.6 dB, the wireless one at -49.6 dB and the desktop track at -22.3 dB, above the voice.

The voice needs lifting and the desktop needs cutting, so the gains move in opposite directions. The wireless mic is far enough below the wired one that levelling the two would need more lift than one track accepts, so it lands a few dB under the wired mic instead.

```powershell
bun run dev media mix "Z:\recordings\2026-12-12 07-02-29.mkv" "Z:\recordings\2026-12-12 07-02-29 - balanced audio mix.mp4" --track 0=-7.9 --track 1=6.0 --track 2=24 --offset 2=-74.5
```

The result is -17.9 LUFS integrated, 6.1 LU range and -3.0 dBFS true peak, with the video stream bit-exact against the source.

## Example eight: a long session with a continuous desktop bed

This one runs close to an hour, and the desktop track behaves differently from the examples above. It is not a track that comes and goes with the voice but a bed under the whole session, while the voice arrives in bursts.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -17.4 LUFS | 0.7 dBFS |
| wired mic | -23.7 LUFS | -4.9 dBFS |
| wireless mic | -36.2 LUFS | 0.3 dBFS |

The voice is quiet and peaky at the same time. Over the frames where the wired mic is at or above its own 90th percentile it sits at -29.7 dB, while its loudest instants reach -4.9 dBFS. The desktop bed sits at -26.5 dB over those same frames, above the voice, so the voice takes the large lift and the bed stays under it. The desktop also clips in the source, so it takes the biggest cut of the three.

The wireless mic trails the wired one and the gap grows over the session, which fits 13 ppm of clock error. As in the example above the flush offset is not the one the arithmetic gives: 60 ms leaves the wireless mic ahead of the wired one and 57.5 ms is the flush value.

```powershell
bun run dev media mix "Z:\recordings\2026-12-14 01-20-27.mkv" "Z:\recordings\2026-12-14 01-20-27 - balanced audio mix.mp4" --track 0=-2.3 --track 1=11.6 --track 2=22.4 --offset 2=-57.5 --drift 2=13
```

The result is -18.9 LUFS integrated, 10.4 LU range and -2.0 dBFS true peak, with the video stream bit-exact against the source.

The first attempt gave the desktop -9.9 dB, the wired mic 4.0 dB and the wireless mic 14.8 dB. The balance was right and the voice sat 10 dB above the bed, but the mix measured -25.6 LUFS. The sum integrates lower than the sum of its parts here, because the bed keeps blocks above the loudness gate that the voice alone excluded, and those quiet blocks pull the mean down. Lifting all three tracks by the same 7.6 dB keeps the balance and lands the mix on target.

## Example nine: a dead desktop track and two live mics

The desktop track of this recording is digital silence, so the mix names only the two microphones and the video stream stays bit-exact without it.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -70.0 LUFS | -inf dBFS |
| wired mic | -22.7 LUFS | -5.0 dBFS |
| wireless mic | -38.6 LUFS | -5.7 dBFS |

The wireless mic sits 17.6 dB below the wired one over the speaking frames, so it takes a large lift to land near it. It trails the wired mic by about 108 ms, with a small clock error of 15 ppm, and the flush offset is 96.5 ms rather than the 104 ms the arithmetic gives.

```powershell
bun run dev media mix "Z:\recordings\2026-12-14 02-23-26.mkv" "Z:\recordings\2026-12-14 02-23-26 - balanced audio mix.mp4" --track 1=3.7 --track 2=18.3 --offset 2=-96.5 --drift 2=15
```

The result is -18.0 LUFS integrated, 11.1 LU range and -2.7 dBFS true peak, with the video stream bit-exact against the source.

## Example ten: a dead desktop track over a long session

The desktop track of this recording is digital silence for the whole session, so the mix names only the two microphones. The session runs past fifty minutes, long enough for the clock error between the two mics to show.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -70.0 LUFS | -inf dBFS |
| wired mic | -20.0 LUFS | -4.8 dBFS |
| wireless mic | -36.3 LUFS | -6.3 dBFS |

The wireless mic trails the wired one by 52.8 ms at the start of the session and the gap grows 12.2 ppm, so it is about 91 ms behind by the end. The flush offset is 46.3 ms, not the 52.8 ms the arithmetic gives, for the same reason as the example above.

```powershell
bun run dev media mix "Z:\recordings\2026-12-14 12-47-32.mkv" "Z:\recordings\2026-12-14 12-47-32 - balanced audio mix.mp4" --track 1=0.3 --track 2=16.3 --offset 2=-46.3 --drift 2=12
```

The result is -17.8 LUFS integrated, 6.4 LU range and -2.5 dBFS true peak, with the video stream bit-exact against the source. The wireless mic lands 3 dB under the wired one over the speaking frames.

The first attempt gave the wired mic 1.0 dB and the wireless 17.0 dB, and measured -17.3 LUFS with a -2.4 dBFS true peak. Pulling every track down 0.7 dB to reach the target moved the integrated loudness only 0.5 dB and the true peak hardly at all, because the limiter takes the difference. A mix that sits against the limiter does not move as much as the gains suggest.

## Example eleven: a short recording with two mics and no desktop

The desktop track is silent from the first second to the last, so the mix names only the two microphones. The session runs under four minutes, which is short enough that the lag measurement scatters.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -70.0 LUFS | -inf dBFS |
| wired mic | -17.9 LUFS | -5.0 dBFS |
| wireless mic | -30.9 LUFS | -0.7 dBFS |

The wireless mic trails the wired one by about 37.5 ms. Its correlation with the wired mic never reaches the high threshold, and a lag fitted from the windows that do qualify comes out negative, so no drift is applied: a global correlation over the whole file gives the lag, and the width of its broad peak says the resolution is a few milliseconds either way.

The wireless mic reads 13.0 dB below the wired one over the whole file but 17.6 dB below it over the speaking frames, because its noise floor never falls as far. It is peaky as well: its true peak sits far above its integrated loudness, so the lift pushes its brief transients past the limiter's ceiling and the limiter shapes those moments.

```powershell
bun run dev media mix "Z:\recordings\2026-12-18 23-38-48.mkv" "Z:\recordings\2026-12-18 23-38-48 - balanced audio mix.mp4" --track 1=-2.3 --track 2=12.3 --offset 2=-37.5
```

The result is -17.7 LUFS integrated, 9.2 LU range and -2.7 dBFS true peak, with the video stream bit-exact against the source. The first attempt gave the wired mic -1.1 dB and the wireless 13.5 dB and measured -16.8 LUFS; pulling both down 1.2 dB moved the integrated loudness 0.9 dB, because the limiter took the rest.

## Example twelve: one live mic and two silent tracks

Only the wired mic carries anything here: the desktop track and the wireless headset track are both digital silence from the first second to the last, so there is no second microphone to align and no clock error to cancel.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -70.0 LUFS | -inf dBFS |
| wired mic | -16.3 LUFS | -5.6 dBFS |
| wireless mic | -70.0 LUFS | -inf dBFS |

The mix still names two tracks, because the verb takes at least two, and the silent one contributes nothing to the sum.

```powershell
bun run dev media mix "Z:\recordings\2026-12-19 18-33-49.mkv" "Z:\recordings\2026-12-19 18-33-49 - balanced audio mix.mp4" --track 1=-1.7 --track 0=0
```

The result is -18.0 LUFS integrated and 7.0 LU range, with the video stream bit-exact against the source. Its true peak is -7.2 dBFS, a long way under the limiter's ceiling: with one quiet track the limiter never engages, so the peaks stay where the recording put them and only the integrated loudness gets set. The CLI calls the result noisy, which is the wired mic's own floor rather than anything the mix can repair, and the silent headset track cannot add a clean voice to cover it.

## Example thirteen: one voice, a silent headset and a short desktop burst

The wireless headset track is silent again, so there is nothing to align and the lag measurement answers with noise: the correlation between the two mics is zero at every lag and the per-window search wanders over its whole range.

| Track | Integrated | True peak |
|---|---:|---:|
| desktop | -21.1 LUFS | -9.8 dBFS |
| wired mic | -16.0 LUFS | -5.2 dBFS |
| wireless mic | -70.0 LUFS | -inf dBFS |

The desktop track is live but only for one minute in the middle of the session, and its integrated loudness hides that: the loudness measurement counts the minute that carries sound while the envelope reads silence for nine tenths of the recording. What it carries is a short burst of system sound, and it is not the voice, because its correlation with the mic is 0.02 and nothing in the mix doubles up.

The burst peaks eleven decibels under the voice in the same stretch, so it stays a background sound rather than a distraction.

```powershell
bun run dev media mix "Z:\recordings\2026-12-19 18-42-16.mkv" "Z:\recordings\2026-12-19 18-42-16 - balanced audio mix.mp4" --track 0=-6.0 --track 1=-2.0
```

The result is -18.0 LUFS integrated, 7.9 LU range and -7.3 dBFS true peak, with the video stream bit-exact against the source. The true peak sits well under the limiter's ceiling, because the voice alone never reaches it.

## Cutting a part out of a mix

Cut the mixed file, not the source, so the audio is encoded once and the video stays bit-exact. A copy cannot start mid-frame, so it starts on the nearest keyframe at or before the requested time. In the ten minute take the keyframes sit 4.167 s apart and the last one before the six minute mark is at 358.333 s.

```powershell
bun run dev media trim "Z:\recordings\2026-12-07 05-13-24 - balanced audio mix.mp4" 358.333 "Z:\recordings\2026-12-07 05-13-24 - balanced audio mix (from 06-00).mp4"
```

The trimmed file measures -17.0 LUFS and -3.0 dBFS true peak, and its video stream is bit-exact against the tail of the source.

## Joining two mixes

Both halves are mixed first, then joined. The join copies both streams, so nothing is re-encoded and the picture is untouched.

```powershell
bun run dev media join "Z:\recordings\2026-12-04 21-21-58 - balanced audio mix.mp4" "Z:\recordings\2026-12-04 22-02-02 - balanced audio mix.mp4" "Z:\recordings\2026-12-04 21-21-58 - balanced audio mix + 22-02-02.mp4"
```

The joined file holds 116914 video packets and 91342 audio packets, which is the sum of the two halves. The audio timeline is continuous across the splice, with one step of 20 microseconds.

The picture does not start at the same moment as the audio. In the joined file the first video packet sits 21.313 ms after the first audio packet.

It is not the join that did that. Each half on its own already carries the same relationship: its first video packet is at zero while its first audio packet is 21.333 ms early. That is the AAC encoder's priming delay, one encoder frame of silence ahead of the picture. The join carried both packet times over unchanged, and the gap is the same in both halves of the joined file: the second half starts its video at 1835.648 s and its audio at 1835.626687 s. The splice itself moves nothing, and the audio runs across it with a single 20 microsecond step.

## Checking a mix

The video stream can be compared with the source without decoding it, by hashing the copied packets:

```powershell
ffmpeg -v error -i "MIXED.mp4" -map 0:v:0 -c copy -f md5 -
ffmpeg -v error -i "SOURCE.mkv" -map 0:v:0 -c copy -f md5 -
```

The two hashes match on every mix in this set, which is the check that the picture was never re-encoded. The audio has to be measured instead, with ebur128 over the finished file.
