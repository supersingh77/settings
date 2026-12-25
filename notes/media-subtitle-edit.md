---
refs: src/core/media.ts, src/cli/media.ts, src/cli/media-run.ts
---

# Subtitle-driven video edits

> Tightening a recording by cutting the silences that a transcript marks.

## Plan

1. Read the transcript and merge its cues into speech regions.
2. Find the video's keyframes (`ffprobe -select_streams v:0 -skip_frame nokey -show_entries frame=pts_time`). Every cut has to land on one, because a copy-mode cut cannot begin or end inside a group of pictures.
3. Judge each gap on its own: a short gap is dead air and can go, a long gap is a demonstration and keeps a beat.
4. Snap every cut to a keyframe, and drop the ranges that no keyframe can separate.

## Rules of thumb

- **Keyframes set the limit:** the shortest silence that can be removed is one group of pictures, so a recording only loses the silence that fits between keyframes.
- **Trim, then build the audio in one pass:** trimming copies each range's video and audio apart, and the AAC in a trimmed file runs a frame longer than its video. Concatenating those files makes the audio drift against the picture, so cut the audio in one pass (`atrim` per range, then `concat`) and mux it against the copied video.
- **Subtitles follow the cut:** a transcript is timed against the original timeline, so remap the cue times through the same cut list before adding them as a track.
- **A new audio file keeps the picture:** replacing a recording's audio with an external file leaves the video bit-exact (`dev media remux`), and the replacement only needs its level set (`dev media normalize`).
- **Speech enhancers drop instruments:** a speech-trained enhancer reads sustained instrument content as noise and removes it, so enhance the voice and keep the instrument on its own track.

## Related

- [Multi-track audio mix](multi-track-audio-mix.md) — the mix that an edit starts from
- [Media mix worked examples](media-mix-worked-examples.md) — canonical mix commands
