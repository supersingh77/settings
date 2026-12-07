import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { realEnv } from "../runtime/env"
import type { Io } from "./ctx"
import { run } from "./run"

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
