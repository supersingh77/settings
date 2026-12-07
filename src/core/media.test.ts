import { expect, test } from "bun:test"
import {
  audioFiles,
  captureVerdict,
  failureNote,
  levelsVerdict,
  loudnessCommand,
  micCommand,
  parseDeviceList,
  parseLoudness,
  parseVolumedetect,
  volumedetectCommand,
  type LevelRow,
} from "./audio"
import { concatText, denoiseAudio, extractAudio, gainAudio, joinPair, mixAudio, parseMixTracks, remuxAudio, trimVideo } from "./media"

const DEVICES = [
  '[in#0 @ 000001] "Owl Lite Camera" (none)',
  '[in#0 @ 000001]   Alternative name "@device_pnp_\\?\\usb#vid_0c45&pid_6300" (none)',
  '[in#0 @ 000001] "Microphone (Owl Lite Audio)" (audio)',
  '[in#0 @ 000001]   Alternative name "@device_cm_{7A0FFDB4}" (audio)',
  '[in#0 @ 000001] "Analogue 1 + 2 (Focusrite USB Audio)" (audio)',
  'Error opening input file dummy.',
].join("\n")

const VOLUMEDETECT = [
  "[Parsed_volumedetect_0 @ 0] n_samples: 0",
  "[Parsed_volumedetect_0 @ 0] n_samples: 88200",
  "[Parsed_volumedetect_0 @ 0] mean_volume: -21.1 dB",
  "[Parsed_volumedetect_0 @ 0] max_volume: -18.1 dB",
].join("\n")

const LOUDNESS = [
  "  Integrated loudness:",
  "    I:         -21.8 LUFS",
  "  Loudness range:",
  "    LRA:         0.0 LU",
  "  True peak:",
  "    Peak:      -18.1 dBFS",
].join("\n")

const EBUR128 = [
  "[Parsed_ebur128_0 @ 0] t: 0.0999792  TARGET:-23 LUFS    M:-120.7 S:-120.7     I: -70.0 LUFS       LRA:   0.0 LU  TPK: -38.1 dBFS",
  "[Parsed_ebur128_0 @ 0] t: 60  M:-15.0 S:-15.0 I: -18.0 LUFS LRA: 9.9 LU TPK: -2.6 dBFS",
  "Summary:",
  "  Integrated loudness:",
  "    I:         -41.8 LUFS",
  "  Loudness range:",
  "    LRA:         5.7 LU",
  "  True peak:",
  "    Peak:      -2.6 dBFS",
].join("\n")

function row(overrides: Partial<LevelRow>): LevelRow {
  return { file: "x", snrDb: null, noiseDb: null, voiceDb: null, peakDb: null, lufs: null, lra: null, bodyDb: null, midDb: null, highDb: null, ...overrides }
}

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

test("join takes two files and builds a concat list beside the output", () => {
  const command = joinPair("a/first.mp4", "a/second.mp4")
  expect(command.output).toBe("a/first_joined.mp4")
  expect(command.list).toBe("a/first_joined.mp4.list")
  expect(command.argv).toEqual(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", command.list, "-c", "copy", command.output])
})

test("concat lists quote paths and escape single quotes", () => {
  expect(concatText(["a/it's.mp4", "b.mp4"])).toBe("file 'a/it'\\''s.mp4'\nfile 'b.mp4'\n")
})

test("device list keeps only audio devices", () => {
  expect(parseDeviceList(DEVICES)).toEqual(["Analogue 1 + 2 (Focusrite USB Audio)", "Microphone (Owl Lite Audio)"])
})

test("volumedetect parses the last level row", () => {
  expect(parseVolumedetect(VOLUMEDETECT)).toEqual({ mean: -21.1, peak: -18.1 })
  expect(parseVolumedetect("nothing here")).toEqual({ mean: null, peak: null })
  expect(parseVolumedetect("[x] mean_volume: -91.0 dB")).toEqual({ mean: -91, peak: null })
})

test("a failed probe reports its last error line", () => {
  expect(failureNote([{ code: 0, err: "fine" }])).toBeUndefined()
  expect(failureNote([{ code: 1, err: "banner\n\n  no audio stream  \n" }])).toBe("no audio stream")
  expect(failureNote([{ code: 127, err: "" }])).toBe("ffmpeg exited 127")
})

test("loudness parses integrated loudness, range and true peak", () => {
  expect(parseLoudness(LOUDNESS)).toEqual({ lufs: -21.8, lra: 0, peak: -18.1 })
  expect(parseLoudness(EBUR128)).toEqual({ lufs: -41.8, lra: 5.7, peak: -2.6 })
})

test("levels commands target a segment, a band and a stream", () => {
  const argv = volumedetectCommand("clip.mkv", true, { start: 5, seconds: 12, filter: "lowpass=f=300", stream: 2 })
  expect(argv).toContain("-ss")
  expect(argv).toContain("5")
  expect(argv).toContain("-map")
  expect(argv).toContain("0:a:2")
  expect(argv).toContain("lowpass=f=300,volumedetect")
  expect(argv.at(-1)).toBe("NUL")
  expect(loudnessCommand("clip.mkv", true, 1)).toContain("0:a:1")
  expect(micCommand("Mic", 5, true).join(" ")).toContain("audio=Mic")
})

test("capture verdicts match the old thresholds", () => {
  expect(captureVerdict(null, null)).toBe("FAILED to open")
  expect(captureVerdict(-91, -88)).toContain("SILENT")
  expect(captureVerdict(-60, -40)).toContain("very quiet")
  expect(captureVerdict(-40, -20)).toContain("quiet")
  expect(captureVerdict(-25, -2)).toContain("hot")
  expect(captureVerdict(-25, -10)).toBe("healthy")
})

test("levels verdicts keep the old noise, clipping, loudness and tone checks", () => {
  expect(levelsVerdict(row({ snrDb: 35 }))).toBe("clean")
  expect(levelsVerdict(row({ snrDb: 25 }))).toBe("usable")
  expect(levelsVerdict(row({ snrDb: 10 }))).toBe("NOISY")
  expect(levelsVerdict(row({ snrDb: 1 }))).toContain("no silent lead-in")
  expect(levelsVerdict(row({ peakDb: -2, lufs: -35 }))).toContain("near clipping")
  expect(levelsVerdict(row({ lufs: -35 }))).toContain("too quiet")
  expect(levelsVerdict(row({ highDb: -10, midDb: -20 }))).toContain("harsh/sibilant")
  expect(levelsVerdict(row({ bodyDb: -5, midDb: -20 }))).toContain("boomy")
  expect(levelsVerdict(row({}))).toBe("balanced")
})

test("audio files are filtered by extension", () => {
  expect(audioFiles(["b.MP4", "a.wav", "notes.txt", "c.mkv"])).toEqual(["a.wav", "b.MP4", "c.mkv"])
})
