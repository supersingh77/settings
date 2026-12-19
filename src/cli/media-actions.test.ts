import { expect, test } from "bun:test"
import { verbNamed } from "./verbs"
import { mediaVerbs } from "./media"

const media = mediaVerbs[0]!

test("only the measuring actions are read-only", () => {
  for (const action of ["levels", "mic", "align", "plan"]) expect(media.readOnly?.({ positional: [action] })).toBe(true)
  for (const action of ["extract", "remux", "join", "trim", "mix", "gain", "normalize", "denoise", "bogus", ""]) {
    expect(media.readOnly?.({ positional: [action] })).toBe(false)
  }
  expect(media.readOnly?.({ positional: [] })).toBe(false)
})

test("inherited object keys are not media actions", () => {
  for (const action of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
    expect(media.readOnly?.({ positional: [action] })).toBe(false)
  }
})

test("the media verb is registered once", () => {
  expect(verbNamed("media")).toBe(media)
})
