import { describe, expect, test } from "bun:test"
import { boundedNumber, gainDb } from "./media-args"
import { failureDetail, fileProblem } from "./media-io"

describe("boundedNumber", () => {
  test("accepts values inside the range, edges included", () => {
    expect(boundedNumber("-60", -60, 24, "x")).toBe(-60)
    expect(boundedNumber("24", -60, 24, "x")).toBe(24)
    expect(gainDb("3.5")).toBe(3.5)
  })

  test("rejects empty, non-numeric, infinite and out-of-range input", () => {
    for (const raw of ["", " ", "abc", "Infinity", "25", "-61"]) {
      expect(() => boundedNumber(raw, -60, 24, "bad")).toThrow("bad")
    }
  })
})

describe("media io helpers", () => {
  test("failureDetail prefers stderr and falls back to the exit code", () => {
    expect(failureDetail({ code: 1, out: "", err: " boom \n" })).toBe("boom")
    expect(failureDetail({ code: 3, out: "", err: "" })).toBe("ffmpeg exited 3")
  })

  test("fileProblem names missing paths and directories", async () => {
    expect(await fileProblem("/definitely/not/here.mp4")).toBe("not found: /definitely/not/here.mp4")
    expect(await fileProblem(import.meta.dir)).toBe(`not a file: ${import.meta.dir}`)
    expect(await fileProblem(import.meta.path)).toBeUndefined()
  })
})
