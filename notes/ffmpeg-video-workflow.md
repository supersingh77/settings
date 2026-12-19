---
refs:
---

# FFmpeg Video Workflow

> My preferred way to join and trim video clips with ffmpeg.
> Philosophy: **lossless first** — stream copy (`-c copy`) whenever possible, never re-encode unless the clips are incompatible.

---

## Core preference

- **Lossless concat** for joining clips that share the same codec/resolution/framerate/audio.
- **Stream copy** (`-c copy`) for trimming — instant, no quality loss.
- Only re-encode when clips are incompatible (different resolution, fps, or codec).
- Order clips **chronologically by filename timestamp** (e.g. `VID_20260905_160401.mp4` before `VID_20260905_161259.mp4`).

---

## Join (concat) — lossless

Works when all clips are the same format (same codec, resolution, fps, audio). Phone/OBS recordings from the same source usually qualify.

```powershell
# 1. Create a concat list file (same folder as the clips)
#    clips.txt:
#    file 'VID_20260905_160401.mp4'
#    file 'VID_20260905_161259.mp4'

# 2. Join (instant, no quality loss)
ffmpeg -f concat -safe 0 -i clips.txt -c copy "joined.mp4"
```

### Verify compatibility first

```powershell
ffmpeg -i "clip1.mp4" 2>&1 | Select-String "Duration|Stream"
ffmpeg -i "clip2.mp4" 2>&1 | Select-String "Duration|Stream"
```

Check that both show the same:
- Video codec (e.g. `h264`)
- Resolution (e.g. `1920x1080`)
- Framerate (e.g. `30 fps`)
- Audio codec + sample rate (e.g. `aac 48000 Hz`)

If they match → lossless concat. If not → use the re-encode fallback below.

`bun run dev media join` runs this comparison with ffprobe and refuses a mismatch before writing anything.

### Re-encode fallback (incompatible clips)

```powershell
ffmpeg -i "clip1.mp4" -i "clip2.mp4" `
  -filter_complex "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]" `
  -map "[v]" -map "[a]" "joined.mp4"
```

Slower, re-encodes, but handles mismatched clips.

---

## Trim — lossless

```powershell
bun run dev media trim "input.mp4" 00:06:26 "output.mp4" --duration 00:02:50
```

That copies every stream. A copy cannot start mid-frame, so it starts on the keyframe at or before the start, and the result can run past the requested length by up to one keyframe interval. Omit `--duration` to keep the tail.

The raw equivalent:

```powershell
ffmpeg -ss 00:06:26 -i "input.mp4" -t 00:02:50 -c copy -avoid_negative_ts make_zero "output.mp4"
```

| Parameter | What it does |
|-----------|-------------|
| `-ss` | Start position |
| `-t` | Length to keep |
| `-c copy` | Copy every stream without re-encoding |

---

## Notes

- Twitch VODs / OBS recordings from the same session are usually compatible → lossless concat works.
- Always verify the joined/trimmed output plays correctly before deleting sources.
- The concat list file (`clips.txt`) is temporary — delete it after use.
- Big files: a 54-min 1080p clip at ~20 Mbps is ~7.7 GB. Expect large outputs when sources are large.

---

## Related

- `bun run dev media join <first> <second> [output]` — lossless concat of two clips
- `bun run dev media trim <file> <start> [output] [--duration <time>]` — lossless cut
- `bun run dev media gain <file> <dB> [output] [--track <index>]` — change the audio level, copying the picture
- `bun run dev media normalize <file> [output] [--target <LUFS>] [--track <index>]` — two-pass loudness target
- `bun run dev media remux <video> <audio> [output]` — put cleaned audio back into the original video, copying the video stream
- [Multi-track audio mix](multi-track-audio-mix.md) — balancing the separate audio tracks of one recording
- [Media mix worked examples](media-mix-worked-examples.md) — measured recipes for the OBS recordings
- [FFmpeg audio trim](ffmpeg-audio-trim.md) — cutting a long track down to a lossless clip
