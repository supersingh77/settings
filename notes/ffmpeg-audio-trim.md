---
refs:
---

# FFmpeg audio trim

Cutting a long track down to a usable piece, without adding loss.

## Convert once, losslessly

A lossy source stays lossy, so the best a conversion can do is stop adding loss. Decode to FLAC once and work on that:

```powershell
ffmpeg -i "track.m4a" -map 0:a:0 -c:a flac -compression_level 8 "track.flac"
```

FLAC stores the decoded samples exactly, so every later step is bit-exact, and Audacity imports and exports FLAC natively.

## Trim with a filter, not an output-side seek

An output-side seek into a FLAC input writes a file of the right length that contains silence. The same seek as an input option works, but the filter cannot drift:

```powershell
ffmpeg -i "track.flac" -af "atrim=start=1800:end=2300,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=2,afade=t=out:st=498:d=2" -c:a flac "clip.flac"
```

`atrim` cuts on exact samples and `asetpts` restarts the clock, so the fades land where they should.

## Pick the stretch by measuring it

Decode to a low-rate mono copy and take the level of every minute. The loudest sustained run of minutes is the obvious candidate for a backing track, and a window that never dips below the speech floor is the one to use under a voice.

## Verify by comparing samples

Decode the source region and the clip to raw samples and compare them frame by frame. On the last job the clip matched the source on every frame between the end of the fade-in and the start of the fade-out, and the two fade regions were the only differences. A clip of the right length that opens without error is not enough; silence passes both.
