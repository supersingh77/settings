import { expect, test } from "bun:test"
import { speechGap } from "./media-balance"

function tracks(refLevel: number, targetLevel: number): { ref: Float32Array; target: Float32Array } {
  const ref = new Float32Array(100)
  const target = new Float32Array(100)
  for (let i = 0; i < 100; i++) {
    ref[i] = i < 10 ? refLevel : refLevel * 0.001
    target[i] = i < 10 ? targetLevel : targetLevel * 0.001
  }
  return { ref, target }
}

test("speechGap reads how far a track sits below the loud one", () => {
  const { ref, target } = tracks(1, 0.1)
  const gap = speechGap(ref, target)
  expect(gap.gapDb).toBeCloseTo(20, 1)
  expect(gap.frames).toBeGreaterThan(0)
})

test("speechGap reads a silent track as a very wide gap", () => {
  const { ref } = tracks(1, 0.1)
  const gap = speechGap(ref, new Float32Array(100))
  expect(gap.gapDb).toBeGreaterThan(60)
})

test("speechGap reports nothing without frames to compare", () => {
  const gap = speechGap(new Float32Array(0), new Float32Array(0))
  expect(gap.frames).toBe(0)
  expect(gap.gapDb).toBe(0)
})
