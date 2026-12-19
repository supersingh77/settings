import { expect, test } from "bun:test"
import { ALIGN_RENDER_RATE, ALIGN_SAMPLE_RATE, alignEnvelopes, correctedOffset, envelopeCommand, lagIntercept, rmsEnvelope } from "./media-align"

function pulseTrain(durationSec: number, pulsesSec: readonly number[], shiftMsAt: (tSec: number) => number): Float32Array {
  const n = durationSec * ALIGN_RENDER_RATE
  const out = new Float32Array(n)
  for (const t of pulsesSec) {
    const center = Math.round((t + shiftMsAt(t) / 1000) * ALIGN_RENDER_RATE)
    for (let d = -60; d <= 60; d++) {
      const idx = center + d
      if (idx >= 0 && idx < n) out[idx] = Math.exp(-(d * d) / 160)
    }
  }
  return out
}

test("envelopeCommand extracts 4kHz mono f32le for one stream", () => {
  const argv = envelopeCommand("clip.mkv", 2, "out.f32")
  expect(argv).toContain("0:a:2")
  expect(argv).toContain(String(ALIGN_RENDER_RATE))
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
  expect(result.driftPpm).toBeGreaterThan(45)
  expect(result.driftPpm).toBeLessThan(55)
})

test("correctedOffset takes the residual lag out of the measured offset", () => {
  expect(correctedOffset(-43.9, 2.5)).toBe(-46.4)
  expect(correctedOffset(-35, -2.5)).toBe(-32.5)
})

test("lagIntercept reads the lag at the start of the file", () => {
  const pulses: number[] = []
  for (let t = 5; t < 295; t += 4) pulses.push(t)
  const ref = rmsEnvelope(pulseTrain(300, pulses, () => 0))
  const target = rmsEnvelope(pulseTrain(300, pulses, (t) => 30 + t * 0.05))
  expect(lagIntercept(ref, target)).toBeCloseTo(30, 0)
  const shifted = rmsEnvelope(pulseTrain(300, pulses, (t) => 40 + t * 0.05))
  expect(lagIntercept(ref, shifted)).toBeCloseTo(40, 0)
})

test("a chain that leaves the target late is corrected by the start-of-file lag", () => {
  const pulses = [2, 5, 9, 14, 19, 24]
  const ref = rmsEnvelope(pulseTrain(30, pulses, () => 0))
  const first = alignEnvelopes(ref, rmsEnvelope(pulseTrain(30, pulses, () => 42)))
  expect(first.offsetMs).toBe(-42)
  const chained = alignEnvelopes(ref, rmsEnvelope(pulseTrain(30, pulses, () => 2)))
  const residual = -(chained.offsetMs ?? 0)
  expect(residual).toBe(2)
  expect(correctedOffset(first.offsetMs ?? 0, residual)).toBe(-44)
})

test("a jittering lag does not report a clock drift", () => {
  const pulses: number[] = []
  for (let t = 5; t < 295; t += 4) pulses.push(t)
  const ref = rmsEnvelope(pulseTrain(300, pulses, () => 0))
  const target = rmsEnvelope(pulseTrain(300, pulses, (t) => 30 + 12 * Math.sin(t / 37)))
  const result = alignEnvelopes(ref, target)
  expect(Math.abs((result.offsetMs ?? 0) + 30)).toBeLessThan(6)
  expect(result.driftPpm).toBeNull()
})

test("alignEnvelopes reports silent tracks without fabricating a lag", () => {
  const ref = rmsEnvelope(pulseTrain(10, [2, 5], () => 0))
  const silent = new Float32Array(10 * ALIGN_RENDER_RATE)
  const result = alignEnvelopes(ref, silent)
  expect(result.silent).toBe("target")
  expect(result.offsetMs).toBeNull()
  expect(result.driftPpm).toBeNull()
})
