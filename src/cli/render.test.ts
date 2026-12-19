import { expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { realEnv } from "../runtime/env"
import type { Delta } from "../core/plan"
import type { Describe, Restore } from "./contract"
import type { Io } from "./ctx"
import { renderDescribe, renderMailSource } from "./render"
import {
  renderCapture,
  renderDrift,
  renderDshStart,
  renderDshStop,
  renderLevels,
  renderMaintenance,
  renderMediaCommand,
  renderMic,
  renderPlan,
  renderRestore,
  renderUad,
  renderAlign,
} from "./report"
import { run } from "./run"

const deltas: Delta[] = [
  { facet: "winget", managed: true, changes: [{ kind: "add", id: "winget:A" }, { kind: "remove", id: "winget:B" }] },
  { facet: "taskbar", managed: false, changes: [{ kind: "modify", id: "taskbar:x" }] },
]
const quiet: Delta[] = [{ facet: "winget", managed: true, changes: [] }]
const step = { id: "winget:A", item: "winget:A", argv: ["winget", "install", "A"], destructive: false }
const base: Restore = { dryRun: false, manual: ["manual: taskbar changed taskbar:x"], plan: { device: "d", steps: [step] }, results: [], remaining: deltas }

test("drift and capture render only from their data", () => {
  expect(renderDrift({ device: "d", drifted: true, deltas })).toBe("winget missing winget:A\nwinget extra winget:B\ntaskbar changed taskbar:x")
  expect(renderDrift({ device: "d", drifted: false, deltas: quiet })).toBe("no drift")
  expect(renderCapture({ device: "d", dryRun: true, deltas })).toContain("would change: winget missing winget:A")
  expect(renderCapture({ device: "d", dryRun: false, deltas: quiet })).toBe("store already matches live")
})

test("restore renders dry-run, failure, convergence and leftovers", () => {
  expect(renderRestore({ ...base, dryRun: true })).toBe("winget:A: winget install A\nmanual: taskbar changed taskbar:x")
  expect(renderRestore({ ...base, dryRun: true, plan: { device: "d", steps: [] } })).toContain("nothing to do")
  const failed = { ...base, results: [{ step, code: 1, err: "boom" }] }
  expect(renderRestore(failed)).toBe("step winget:A failed: boom")
  expect(renderRestore({ ...base, results: [{ step, code: 0, err: "" }], converged: true })).toBe("converged\nmanual: taskbar changed taskbar:x")
  expect(renderRestore({ ...base, converged: false })).toBe("winget missing winget:A\nwinget extra winget:B")
})

test("maintenance, uad, dsh and media failures render from data", () => {
  const plan = { device: "d", group: "update" as const, steps: [{ id: "a", argv: ["x", "1"], destructive: false }] }
  expect(renderMaintenance({ dryRun: true, ...plan })).toBe("a: x 1")
  expect(renderMaintenance({ dryRun: false, ...plan, results: [{ id: "a", code: 0, err: "" }] })).toBe("ran 1 tasks")
  expect(renderMaintenance({ dryRun: false, ...plan, results: [{ id: "a", code: 2, err: "nope" }] })).toBe("a: failed (exit 2: nope)")
  expect(renderUad({ argv: ["gio"], code: 1, err: "no display" })).toBe("no display")
  expect(renderUad({ argv: ["gio"], code: 0, err: "" })).toBe("launched UAD-NG")
  expect(renderDshStart({ running: true, pid: 7, url: "u" })).toBe("already running (PID 7) at u (tokenized URL is in the startup log)")
  expect(renderDshStart({ pid: 9, url: "http://127.0.0.1:3080/?token=abc", log: "/l" })).toBe("started DeepSeek Harness (PID 9) at http://127.0.0.1:3080/?token=abc")
  expect(renderDshStop({ dryRun: true })).toBe("would stop dsh")
  expect(renderMediaCommand({ code: 1, err: "", argv: ["ffmpeg", "-i", "x"] })).toBe("ffmpeg failed: ffmpeg -i x")
  expect(renderMediaCommand({ output: "out.mp4", offsetMs: 21.3 })).toBe("wrote out.mp4 (video-to-audio offset 21.3 ms)")
  expect(renderMailSource({ code: 1, err: "" })).toBe("git archive failed")
})

test("mic and levels measurements are in the data and render without a host", () => {
  const mic = renderMic({ devices: ["Mic A", "Mic B"], seconds: 5, readings: [
    { device: "Mic A", code: 0, mean: -20, peak: -6 },
    { device: "Mic B", code: 1, mean: null, peak: null },
  ] })
  expect(mic).toBe("measuring 2 microphone(s) for 5s\nMic A  mean -20.0 dB  peak -6.0 dB  healthy\nMic B  mean n/a  peak n/a  FAILED to open")
  const row = { file: "a.wav", snrDb: 35, noiseDb: -60, voiceDb: -25, peakDb: -8, lufs: -20, lra: 5, truePeak: -2.4, bodyDb: -30, midDb: -28, highDb: -35 }
  expect(renderLevels({ files: ["a.wav"], rows: [row] })).toContain("a.wav  snr=35.0 dB  noise=-60.0 dB")
  expect(renderLevels({ files: ["a.wav"], rows: [row] })).toContain("tp=-2.4 dBFS")
  expect(renderLevels({ files: [], dryRun: true, argvs: [["a", "b"], ["c"]] })).toBe("a b\nc")
  expect(renderAlign({ file: "a.mkv", refTrack: 1, targetTrack: 2, offsetMs: -46.3, driftPpm: 12, correlation: 0.85, durationSec: 300 })).toBe("a.mkv  --offset 2=-46.3  --drift 2=12  corr=0.85  (300s)")
  expect(renderAlign({ file: "a.mkv", refTrack: 1, targetTrack: 2, silent: "target" })).toBe("a.mkv  track 1 vs 2  silent (target)")
  expect(renderPlan({
    file: "a.mkv",
    targetLufs: -18,
    tracks: [
      { stream: 0, title: "desktop", lufs: -70, lra: 0, truePeak: null, role: "silent", gainDb: null },
      { stream: 1, title: "wired", lufs: -20, lra: 6, truePeak: -4.8, role: "mic", gainDb: 1 },
    ],
    command: 'bun run dev media gain "a.mkv" 1 --track 1',
  })).toContain("track 0 (desktop)  [silent]")
})

test("describe names the environment its payload carries", () => {
  const data: Describe = {
    verbs: [],
    flags: {},
    env: { DEV_POLICY: "open" },
    exit: {},
    devices: [],
    facets: [],
    lint: {},
    scanned: [],
    schemas: {},
  }
  expect(renderDescribe(data)).toContain("use --json for flags, exit codes, environment and schemas")
})

const io = (out: string[], err: string[]): Io => ({
  out: (line) => out.push(line),
  err: (line) => err.push(line),
  stdin: async () => "",
  now: () => new Date("2026-12-04T00:00:00Z"),
  hostname: () => "h",
})

test("media levels puts its measurements in the JSON payload", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dev-"))
  try {
    await writeFile(join(dir, "a.wav"), "x")
    const out: string[] = []
    const err: string[] = []
    const env = { ...realEnv(dir, () => {}), run: async () => ({ code: 0, out: "", err: "mean_volume: -20.0 dB\nmax_volume: -4.0 dB" }) }
    expect(await run(["media", "levels", join(dir, "a.wav"), "--json"], { root: dir, io: io(out, err), env })).toBe(0)
    const rows = JSON.parse(out[0] ?? "").rows
    expect(rows[0].voiceDb).toBe(-20)
    expect(err.join("\n")).toContain("voice=-20.0 dB")
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test("media levels reports a probe failure instead of a silent n/a row", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dev-"))
  try {
    await writeFile(join(dir, "clip.txt"), "x")
    const out: string[] = []
    const err: string[] = []
    const env = { ...realEnv(dir, () => {}), run: async () => ({ code: 1, out: "", err: "no audio stream" }) }
    expect(await run(["media", "levels", join(dir, "clip.txt"), "--json"], { root: dir, io: io(out, err), env })).toBe(0)
    expect(JSON.parse(out[0] ?? "").rows[0].problem).toBe("no audio stream")
    expect(err.join("\n")).toContain("FAILED: no audio stream")
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
