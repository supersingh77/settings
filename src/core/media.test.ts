import { expect, test } from "bun:test"
import { concatText, denoiseAudio, extractAudio, joinPair, mixAudio, parseMixTracks, remuxAudio, trimVideo } from "./media"
import { gainAudio, loudnormMeasure, normalizeAudio } from "./media-audio"
import { audioVideoOffsetMs, parseProbe, probeMismatch } from "./media-probe"

const PROBE = JSON.stringify({
  streams: [
    { codec_type: "video", codec_name: "h264", width: 1920, height: 1080, r_frame_rate: "30/1" },
    { codec_type: "audio", codec_name: "aac", sample_rate: "48000", channels: 2 },
  ],
})

test("extract keeps the video name, copies the audio stream and can name one", () => {
  const command = extractAudio("/videos/clip one.mp4")
  expect(command.output).toBe("/videos/clip one_audio.m4a")
  expect(command.argv).toEqual(["ffmpeg", "-y", "-i", "/videos/clip one.mp4", "-vn", "-c:a", "copy", "/videos/clip one_audio.m4a"])
  expect(extractAudio("a/b.mkv", undefined, 2).argv).toContain("0:a:2")
})

test("remux copies video and encodes the new audio", () => {
  const command = remuxAudio("a/b.mkv", "a/b.m4a")
  expect(command.output).toBe("a/b_remuxed.mp4")
  expect(command.argv).toContain("0:v:0")
  expect(command.argv).toContain("1:a:0")
  expect(command.argv).toContain("192k")
  expect(remuxAudio("v.mp4", "a.m4a", "out.mp4").output).toBe("out.mp4")
})

test("denoise copies video and runs the local noise filter", () => {
  const command = denoiseAudio("a/b.mkv")
  expect(command.output).toBe("a/b_denoised.mp4")
  expect(command.argv).toContain("afftdn")
  expect(command.argv).toContain("copy")
})

test("trim copies every stream from the keyframe before the start", () => {
  const command = trimVideo("Z:\\clips\\take.mkv", "00:06:26", "00:02:50")
  expect(command.output).toBe("Z:\\clips\\take_trimmed.mkv")
  expect(command.argv.slice(0, 8)).toEqual(["ffmpeg", "-y", "-ss", "00:06:26", "-i", "Z:\\clips\\take.mkv", "-t", "00:02:50"])
  expect(command.argv).toContain("0")
  expect(command.argv).toContain("copy")
  expect(command.argv).toContain("make_zero")
  expect(trimVideo("a/b.mp4", "5").output).toBe("a/b_trimmed.mp4")
  expect(trimVideo("a/b.mp4", "5").argv).not.toContain("-t")
  const flac = trimVideo("a/track.flac", "00:30:00", "00:08:20")
  expect(flac.output).toBe("a/track_trimmed.flac")
  expect(flac.argv).toContain("atrim=start=1800:end=2300,asetpts=PTS-STARTPTS")
  expect(flac.argv).toContain("flac")
})

test("gain encodes the audio and keeps the picture", () => {
  const video = gainAudio("Z:\\clips\\take.mp4", -6)
  expect(video.output).toBe("Z:\\clips\\take_gained.mp4")
  expect(video.argv).toContain("0:v?")
  expect(video.argv).toContain("volume=-6dB")
  expect(video.argv).toContain("copy")
  expect(gainAudio("Z:\\clips\\take.wav", 3).output).toBe("Z:\\clips\\take_gained.m4a")
  const one = gainAudio("a.mkv", -3, undefined, 2)
  expect(one.argv).toContain("0:a:2")
  expect(one.argv).not.toContain("0:a")
})

test("normalize applies the measurements from the first pass", () => {
  const measured = { input_i: "-23.4", input_tp: "-2.1", input_lra: "7.3", input_thresh: "-33.9", offset: "0.0" }
  const command = normalizeAudio("Z:\\clips\\take.mp4", -18, measured)
  const filter = command.argv[command.argv.indexOf("-af") + 1]
  expect(command.output).toBe("Z:\\clips\\take_normalized.mp4")
  expect(filter).toContain("loudnorm=I=-18:TP=-1.5:LRA=11")
  expect(filter).toContain("measured_I=-23.4")
  expect(filter).toContain("linear=true")
  expect(command.argv).toContain("copy")
  expect(normalizeAudio("a.wav", -16, measured).output).toBe("a_normalized.m4a")
  expect(normalizeAudio("a.mkv", -18, measured, undefined, 2).argv).toContain("0:a:2")
})

test("the loudnorm probe reads one audio stream", () => {
  const argv = loudnormMeasure("a.mkv", -18, "NUL", 2)
  expect(argv).toContain("0:a:2")
  expect(argv.join(" ")).toContain("print_format=json")
  expect(argv.at(-1)).toBe("NUL")
})

test("mix maps selected audio tracks, applies gains and copies video", () => {
  const tracks = parseMixTracks(["0=-5", "1=-3", "2=9"], ["2=-62"], ["2=5"])
  const command = mixAudio("a/recording.mkv", tracks)
  const filter = command.argv[command.argv.indexOf("-filter_complex") + 1]
  expect(command.output).toBe("a/recording_mixed.mp4")
  expect(mixAudio("Z:\\Recordings\\recording.mkv", tracks).output).toBe("Z:\\Recordings\\recording_mixed.mp4")
  expect(filter).toContain("[0:a:0]volume=-5dB[t0]")
  expect(filter).toContain("[0:a:1]volume=-3dB[t1]")
  expect(filter).toContain("[0:a:2]atempo=1.000005,atrim=start=0.062000,asetpts=PTS-STARTPTS,volume=9dB[t2]")
  expect(filter).toContain("alimiter=limit=0.70:level=0")
  expect(command.argv).toContain("0:v:0")
  expect(command.argv).toContain("copy")
  expect(command.argv).toContain("aac")
})

test("mix track values reject missing, repeated or invalid selections", () => {
  expect(() => parseMixTracks(["0=-5"])).toThrow("at least two")
  expect(() => parseMixTracks(["0=-5", "0=2"])).toThrow("cannot repeat")
  expect(() => parseMixTracks(["one=-5", "1=2"])).toThrow("invalid --track")
  expect(() => parseMixTracks(["0=-61", "1=2"])).toThrow("invalid --track")
  expect(() => parseMixTracks(["0=-5", "1=2"], ["2=-20"])).toThrow("unselected audio index")
  expect(() => parseMixTracks(["0=-5", "1=2"], ["1=-501"])).toThrow("invalid --offset")
  expect(() => parseMixTracks(["0=-5", "1=2"], [], ["1=5001"])).toThrow("invalid --drift")
})

test("join preflight compares the streams both files would copy", () => {
  const first = parseProbe(PROBE)
  const second = parseProbe(PROBE)
  if (first === null || second === null) throw new Error("probe fixture did not parse")
  expect(probeMismatch(first, second)).toBeUndefined()
  const smaller = parseProbe(PROBE.replace("1920", "1280").replace("48000", "44100"))
  if (smaller === null) throw new Error("probe fixture did not parse")
  expect(probeMismatch(first, smaller)).toBe("width differs: 1920 vs 1280")
  const noVideo = parseProbe('{"streams":[{"codec_type":"audio","codec_name":"aac","sample_rate":"48000","channels":2}]}')
  if (noVideo === null) throw new Error("probe fixture did not parse")
  expect(probeMismatch(first, noVideo)).toBe("both inputs need a video stream")
  const extraAudio = parseProbe('{"streams":[{"codec_type":"video","codec_name":"h264","width":1920,"height":1080,"r_frame_rate":"30/1"},{"codec_type":"audio","codec_name":"aac","sample_rate":"48000","channels":2},{"codec_type":"audio","codec_name":"aac","sample_rate":"48000","channels":2}]}')
  if (extraAudio === null) throw new Error("probe fixture did not parse")
  expect(probeMismatch(first, extraAudio)).toBe("audio stream count differs: 1 vs 2")
  expect(parseProbe("not json")).toBeNull()
})

test("join takes two files and builds a concat list beside the output", () => {
  const command = joinPair("a/first.mp4", "a/second.mp4")
  expect(command.output).toBe("a/first_joined.mp4")
  expect(command.list).toBe("a/first_joined.mp4.list")
  expect(command.argv).toEqual(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", command.list, "-c", "copy", command.output])
})

test("concat lists quote paths and escape single quotes", () => {
  expect(concatText(["a/it's.mp4", "b.mp4"])).toBe("file 'a/it'\\''s.mp4'\nfile 'b.mp4'\n")
})

test("audioVideoOffsetMs computes the video-to-audio start offset in ms", () => {
  const info = parseProbe('{"streams":[{"codec_type":"video","start_time":"0.021333"},{"codec_type":"audio","start_time":"0.000000"}]}')
  if (info === null) throw new Error("probe fixture did not parse")
  expect(audioVideoOffsetMs(info)).toBe(21.3)
  expect(audioVideoOffsetMs({ streams: [{ codec_type: "video" }] })).toBeUndefined()
})
