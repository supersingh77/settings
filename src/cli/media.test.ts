import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { realEnv } from "../runtime/env"
import type { Io } from "./ctx"
import { run } from "./run"

const PROBE = '{"streams":[{"codec_type":"video","codec_name":"h264","width":1920,"height":1080,"r_frame_rate":"30/1","start_time":"0.021333"},{"codec_type":"audio","codec_name":"aac","sample_rate":"48000","channels":2,"start_time":"0.000000"}]}'

let dir: string
let out: string[]
let err: string[]

function io(): Io {
  return {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    stdin: async () => "",
    now: () => new Date("2026-11-25T04:12:00Z"),
    hostname: () => "toyhost",
  }
}

async function exec(...argv: string[]): Promise<number> {
  out = []
  err = []
  return run(argv, { root: dir, io: io(), env: realEnv(dir, () => {}) })
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "dev-media-"))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

test("mix dry-run accepts repeated track gains and previews the command", async () => {
  expect(await exec("media", "mix", "clip.mkv", "--track", "0=-5", "--track", "1=2", "--offset", "1=-62", "--drift", "1=5", "--dry-run")).toBe(0)
  expect(out[0]).toContain("[0:a:0]volume=-5dB")
  expect(out[0]).toContain("[0:a:1]atempo=1.000005,atrim=start=0.062000")
  expect(out[0]).toContain("volume=2dB")
  expect(out[0]).toContain("-c:v copy")
  expect(out[0]).toContain("clip_mixed.mp4")
})

test("trim and gain dry-run preview their commands", async () => {
  expect(await exec("media", "trim", "gone.mp4", "00:06:26", "--duration", "00:02:50", "--dry-run")).toBe(0)
  expect(out[0]).toContain("-ss 00:06:26")
  expect(out[0]).toContain("-t 00:02:50")
  expect(out[0]).toContain("gone_trimmed.mp4")
  expect(await exec("media", "gain", "gone.mkv", "-6", "--track", "2", "--dry-run")).toBe(0)
  expect(out[0]).toContain("volume=-6dB")
  expect(out[0]).toContain("0:a:2")
})

test("levels dry-run can measure one audio stream", async () => {
  const file = join(dir, "clip.wav")
  await writeFile(file, "x")
  expect(await exec("media", "levels", file, "--track", "2", "--dry-run")).toBe(0)
  expect(out.join("\n")).toContain("-map 0:a:2")
})

test("normalize dry-run previews the measurement and the encode", async () => {
  expect(await exec("media", "normalize", "gone.mkv", "--target", "-16", "--track", "2", "--dry-run")).toBe(0)
  const lines = (out[0] ?? "").split("\n")
  expect(lines.length).toBe(2)
  expect(lines[0]).toContain("loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json")
  expect(lines[0]).toContain("0:a:2")
  expect(lines[1]).toContain("measured_I=<measured>")
  expect(lines[1]).toContain("gone_normalized.mkv")
})

test("normalize validates its target and keeps it out of other verbs", async () => {
  expect(await exec("media", "normalize", "gone.mkv", "--target", "0", "--dry-run")).toBe(2)
  expect(err.at(-1)).toBe("--target needs LUFS from -40 to -5")
  expect(await exec("media", "gain", "gone.mkv", "-6", "--target", "-16", "--dry-run")).toBe(2)
  expect(err.at(-1)).toBe("media gain does not take --target")
})

test("media rejects flags that belong to another subcommand", async () => {
  expect(await exec("media", "remux", "clip.mkv", "clip.m4a", "--track", "0", "--dry-run")).toBe(2)
  expect(err.at(-1)).toBe("media remux does not take --track")
  expect(await exec("media", "trim", "clip.mp4", "5", "--track", "0", "--dry-run")).toBe(2)
  expect(err.at(-1)).toBe("media trim does not take --track")
  expect(await exec("media", "levels", "clip.wav", "--seconds", "3", "--dry-run")).toBe(2)
  expect(err.at(-1)).toBe("media levels does not take --seconds")
  expect(await exec("media", "mic", "--offset", "0=-5", "--dry-run")).toBe(2)
})

test("media reports a missing input before it runs ffmpeg", async () => {
  expect(await exec("media", "extract", "gone.mkv")).toBe(3)
  expect(err.at(-1)).toBe("not found: gone.mkv")
  expect(await exec("media", "remux", "gone.mkv", "gone.m4a")).toBe(3)
  expect(await exec("media", "join", "gone-a.mkv", "gone-b.mkv")).toBe(3)
  expect(err.at(-1)).toBe("not found: gone-a.mkv")
  expect(await exec("media", "mix", "gone.mkv", "--track", "0=-5", "--track", "1=2")).toBe(3)
})

test("media dry-run previews a command even when the input is absent", async () => {
  expect(await exec("media", "extract", "gone.mkv", "--dry-run")).toBe(0)
  expect(out[0]).toContain("-y")
})

test("join probes both inputs before it writes the list", async () => {
  const first = join(dir, "first.mp4")
  const second = join(dir, "second.mp4")
  await writeFile(first, "x")
  await writeFile(second, "x")
  let probes = 0
  const env = {
    ...realEnv(dir, () => {}),
    run: async (cmd: { argv: string[] }) => {
      if (cmd.argv.some((arg) => arg.includes("ffprobe"))) probes += 1
      return { code: 0, out: PROBE, err: "" }
    },
  }
  out = []
  err = []
  expect(await run(["media", "join", first, second, "--json"], { root: dir, io: io(), env })).toBe(0)
  expect(probes).toBe(3)
  expect(JSON.parse(out[0] ?? "").offsetMs).toBe(21.3)
})

test("align dry-run previews both envelope commands and validates track pairs", async () => {
  expect(await exec("media", "align", "clip.mkv", "--track", "1", "--track", "2", "--dry-run")).toBe(0)
  expect(out.join("\n")).toContain("0:a:1")
  expect(out.join("\n")).toContain("0:a:2")
  expect(out.join("\n")).toContain("<tmp-chained.f32>")
  expect(await exec("media", "align", "clip.mkv", "--track", "1", "--dry-run")).toBe(2)
  expect(err.at(-1)).toContain("two --track")
  expect(await exec("media", "align", "clip.mkv", "--track", "1", "--track", "1", "--dry-run")).toBe(2)
  expect(err.at(-1)).toContain("cannot repeat")
})

test("plan dry-run previews ffprobe and loudness and rejects --track", async () => {
  expect(await exec("media", "plan", "clip.mkv", "--target", "-16", "--dry-run")).toBe(0)
  expect(out.join("\n")).toContain("ffprobe")
  expect(out.join("\n")).toContain("ebur128")
  expect(out.join("\n")).toContain("<tmp-trial.m4a>")
  expect(await exec("media", "plan", "clip.mkv", "--track", "0", "--dry-run")).toBe(2)
  expect(err.at(-1)).toBe("media plan does not take --track")
})

test("join refuses inputs whose streams differ", async () => {
  const first = join(dir, "first.mp4")
  const second = join(dir, "second.mp4")
  await writeFile(first, "x")
  await writeFile(second, "x")
  let probes = 0
  const env = {
    ...realEnv(dir, () => {}),
    run: async (cmd: { argv: string[] }) => {
      if (!cmd.argv.some((arg) => arg.includes("ffprobe"))) return { code: 0, out: "", err: "" }
      probes += 1
      return { code: 0, out: probes === 1 ? PROBE : PROBE.replace("1920", "1280"), err: "" }
    },
  }
  expect(await run(["media", "join", first, second], { root: dir, io: io(), env })).toBe(3)
  expect(err.at(-1)).toBe("media join: width differs: 1920 vs 1280")
})
