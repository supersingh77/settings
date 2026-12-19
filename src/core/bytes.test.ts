import { expect, test } from "bun:test"
import { floatsOf } from "./bytes"

function encode(values: readonly number[]): Uint8Array {
  const floats = Float32Array.from(values)
  return new Uint8Array(floats.buffer)
}

test("floatsOf decodes little-endian float32 samples", () => {
  expect([...floatsOf(encode([0.5, -2, 1024]))]).toEqual([0.5, -2, 1024])
})

test("floatsOf handles views whose byte offset is not a multiple of four", () => {
  const raw = encode([0.25, 0.75])
  const padded = new Uint8Array(raw.byteLength + 3)
  padded.set(raw, 3)
  expect([...floatsOf(padded.subarray(3))]).toEqual([0.25, 0.75])
})

test("floatsOf drops a trailing partial sample", () => {
  const raw = encode([1, 2])
  expect([...floatsOf(raw.subarray(0, 6))]).toEqual([1])
  expect(floatsOf(new Uint8Array(3)).length).toBe(0)
})
