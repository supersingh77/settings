import { expect, test } from "bun:test"
import { classifyTrack, planCommand, planMix, shiftGains, type MeasuredTrack } from "./media-plan"

const TRACKS: MeasuredTrack[] = [
  { stream: 0, title: "desktop", lufs: -70, lra: 0, truePeak: null },
  { stream: 1, title: "wired mic", lufs: -20, lra: 6, truePeak: -4.8 },
  { stream: 2, title: "wireless mic", lufs: -36.3, lra: 7, truePeak: -6.3 },
]

test("classifyTrack separates silent, desktop and mic streams", () => {
  expect(classifyTrack(TRACKS[0]!, 3)).toBe("silent")
  expect(classifyTrack({ stream: 0, title: "desktop", lufs: -15, lra: 4, truePeak: -1 }, 3)).toBe("desktop")
  expect(classifyTrack({ stream: 0, lufs: -15, lra: 4, truePeak: -1 }, 3)).toBe("desktop")
  expect(classifyTrack(TRACKS[1]!, 3)).toBe("mic")
})

test("planMix skips silent tracks and builds a mix command with alignments", () => {
  const align = new Map([[2, { offsetMs: -46.3, driftPpm: 12 }]])
  const plan = planMix("rec.mkv", TRACKS, -18, align)
  expect(plan.tracks[0]?.role).toBe("silent")
  expect(plan.tracks[0]?.gainDb).toBeNull()
  expect(plan.tracks[1]?.gainDb).toBe(1)
  expect(plan.tracks[2]?.gainDb).toBe(15.3)
  expect(plan.command).toBe('bun run dev media mix "rec.mkv" --track 1=1 --track 2=15.3 --offset 2=-46.3 --drift 2=12')
})

test("planMix sets the second mic from the speaking frames when it has them", () => {
  const gaps = new Map([[2, 17.6]])
  const plan = planMix("rec.mkv", TRACKS, -18, new Map(), gaps)
  expect(plan.tracks[1]?.gainDb).toBe(1)
  expect(plan.tracks[2]?.gainDb).toBe(15.6)
})

test("shiftGains moves every live track by the same amount", () => {
  const plan = planMix("rec.mkv", TRACKS, -18)
  const shifted = shiftGains(plan.tracks, -1.7)
  expect(shifted[0]?.gainDb).toBeNull()
  expect(shifted[1]?.gainDb).toBe(-0.7)
  expect(shifted[2]?.gainDb).toBe(13.6)
  expect(planCommand("rec.mkv", shifted)).toBe('bun run dev media mix "rec.mkv" --track 1=-0.7 --track 2=13.6')
})

test("planMix suggests media gain when only one track is live", () => {
  const plan = planMix("solo.mkv", [TRACKS[0]!, TRACKS[1]!], -18)
  expect(plan.command).toBe('bun run dev media gain "solo.mkv" 2 --track 1')
})
