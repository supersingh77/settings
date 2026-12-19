import { expect, test } from "bun:test"
import { attributes, scalar } from "./want"

test("plain numbers and booleans are typed, everything else stays text", () => {
  expect(scalar("5")).toBe(5)
  expect(scalar("-3")).toBe(-3)
  expect(scalar("2.5")).toBe(2.5)
  expect(scalar("true")).toBe(true)
  expect(scalar("false")).toBe(false)
  expect(scalar("hello")).toBe("hello")
})

test("values that would not survive a number round trip stay text", () => {
  for (const raw of ["1.10", "1.0", "007", "1e3", "0x10", " ", "", "+5", "5 ", "Infinity", "NaN"]) {
    expect(scalar(raw)).toBe(raw)
  }
})

test("attributes keeps the first equals sign as the separator", () => {
  expect(attributes(["version=1.10", "url=a=b", "count=3"])).toEqual({ version: "1.10", url: "a=b", count: 3 })
  expect(() => attributes(["novalue"])).toThrow("--set needs key=value")
  expect(() => attributes(["=x"])).toThrow("--set needs key=value")
})
