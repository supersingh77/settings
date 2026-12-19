import { expect, test } from "bun:test"
import { ALIGN_SAMPLE_RATE, alignEnvelopes, envelopeCommand, rmsEnvelope } from "./media-align"

function pulseTrain(durationSec: number, pulsesSec: readonly number[], shiftMsAt: (tSec: number) => number): Float32Array {
  const n = durationSec * ALIGN_SAMPLE_RATE
  const out = new Float32Array(n)
  for (const t of pulsesSec) {
    const shiftMs = shiftMsAt(t)
    const center = Math.round(t * ALIGN_SAMPLE_RATE + shiftMs)
    for (let d = -15; d <= 15; d++) {
      const idx = center + d
      if (idx >= 0 && idx < n) out[idx] = Math.exp(-(d * d) / 40)
    }
  }
  return out
}

test("envelopeCommand extracts 1kHz mono f32le for one stream", () => {
  const argv = envelopeCommand("clip.mkv", 2, "out.f32")
  expect(argv).toContain("0:a:2")
  expect(argv).toContain("1000")
  expect(argv).toContain("f32le")
  expect(argv.at(-1)).toBe("out.f32")
})

test("alignEnvelopes detects a constant lag on a short signal", () => {
  const pulses = [2, 5, 9, 14, 19, 24]
  const ref = rmsEnvelope(pulseTrain(30, pulses, () => 0))
  const target = rmsEnvelope(pulseTrain(30, pulses, () => 42))
  const result = alignEnvelopes(ref, target)
  expect(result.silent).toBeUndefined()
  expect(result.offsetMs).toBe(-42)
  expect(result.driftPpm).toBeNull()
  expect(result.correlation).toBeGreaterThan(0.9)
})

test("alignEnvelopes detects growing clock drift on a long signal", () => {
  const pulses: number[] = []
  for (let t = 5; t < 295; t += 4) pulses.push(t)
  const ref = rmsEnvelope(pulseTrain(300, pulses, () => 0))
  const target = rmsEnvelope(pulseTrain(300, pulses, (t) => 30 + t * 0.05))
  const result = alignEnvelopes(ref, target)
  expect(result.silent).toBeUndefined()
  expect(result.offsetMs).toBeCloseTo(-30, 0)
  expect(result.driftPpm).toBe(50)
})

test("alignEnvelopes reports silent tracks without fabricating a lag", () => {
  const ref = rmsEnvelope(pulseTrain(10, [2, 5], () => 0))
  const silent = new Float32Array(10 * ALIGN_SAMPLE_RATE)
  const result = alignEnvelopes(ref, silent)
  expect(result.silent).toBe("target")
  expect(result.offsetMs).toBeNull()
  expect(result.driftPpm).toBeNull()
})
