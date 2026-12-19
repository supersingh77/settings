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
  parseLoudnorm,
  parseVolumedetect,
  volumedetectCommand,
  type LevelRow,
} from "./audio"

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

const LOUDNORM = [
  "[Parsed_loudnorm_0 @ 0]",
  "{",
  '\t"input_i" : "-23.43",',
  '\t"input_tp" : "-2.10",',
  '\t"input_lra" : "7.30",',
  '\t"input_thresh" : "-33.87",',
  '\t"output_i" : "-18.02",',
  '\t"target_offset" : "0.02"',
  "}",
].join("\n")

function row(overrides: Partial<LevelRow>): LevelRow {
  return { file: "x", snrDb: null, noiseDb: null, voiceDb: null, peakDb: null, lufs: null, lra: null, truePeak: null, bodyDb: null, midDb: null, highDb: null, ...overrides }
}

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

test("loudnorm prints the measurements the second pass needs", () => {
  expect(parseLoudnorm(LOUDNORM)).toEqual({
    input_i: "-23.43",
    input_tp: "-2.10",
    input_lra: "7.30",
    input_thresh: "-33.87",
    offset: "0.02",
  })
  expect(parseLoudnorm("no json")).toBeNull()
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
