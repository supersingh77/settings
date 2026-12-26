---
refs: src/core/media.ts, src/cli/media.ts, src/core/media-audio.ts
---

# Media delivery to platforms

> Making a recording uploadable to social posts and messaging apps.

## What platforms accept

- **Video codec:** AV1 in MP4 is rejected by X and by most messaging apps with an "incompatible video codec" error. H.264 in MP4 with `yuv420p` pixels and AAC audio is the combination every one of them takes.
- **Frame size:** even width and height, and a standard height. OBS writes 1082 pixels here, so scale to 1080 before uploading.
- **Size:** WhatsApp takes 16 MB for a video and 100 MB as a document, Signal 100 MB, Telegram 2 GB, Discord 500 MB, X 512 MB. Messaging apps therefore need their own, smaller copy rather than the master.

## Making the copies

The CLI copies the picture, so it cannot produce a platform-ready file on its own: `dev media remux` keeps whatever codec the source carries. Transcode with ffmpeg instead.

```powershell
ffmpeg -i "mix.mp4" -vf "scale=1920:1080" -c:v libx264 -profile:v high -level 4.2 -preset medium -crf 21 -pix_fmt yuv420p -r 60 -c:a aac -b:a 128k -movflags +faststart "x-upload.mp4"
ffmpeg -i "mix.mp4" -vf "scale=1280:720,fps=30" -c:v libx264 -profile:v main -preset medium -crf 26 -pix_fmt yuv420p -c:a aac -b:a 96k -movflags +faststart "messaging.mp4"
```

- **Size to the tightest app:** a two-pass encode at a fixed bitrate lands on a known size, which is how the small copy stays under the WhatsApp limit.
- **Static pictures compress cheaply:** these recordings are mostly a fixed camera view, so a low bitrate still looks clean and the audio costs far less than the picture.
- **Keep the audio AAC:** these apps want it, and a stereo track at 128 kbps is plenty.

## Related

- [Multi-track audio mix](multi-track-audio-mix.md) — the mix that gets delivered
- [OBS recording setup](obs-recording-setup.md) — what the recording looks like before delivery
