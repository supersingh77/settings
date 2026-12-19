---
refs: src/core/media.ts
---

# FFmpeg audio trim

> Cutting a long audio track down to a lossless clip.

## Workflow

1. Decode lossy sources to FLAC once so further edits stay bit-exact: `ffmpeg -i "track.m4a" -map 0:a:0 -c:a flac -compression_level 8 "track.flac"`.
2. Trim with `bun run dev media trim "track.flac" 00:30:00 --duration 00:08:20` (uses `atrim` + `asetpts=PTS-STARTPTS` and FLAC compression level 8; an output-side `-ss` seek into FLAC writes silence).
3. Add fades with raw ffmpeg when needed:

```powershell
ffmpeg -i "track.flac" -af "atrim=start=1800:end=2300,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=2,afade=t=out:st=498:d=2" -c:a flac "clip.flac"
```

Verify clips by comparing decoded raw samples against the source region; a valid file of the right length can still be silence.
