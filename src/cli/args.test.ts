import { expect, test } from "bun:test"
import { parseArgs } from "./args"

test("a value flag may not swallow the next flag", () => {
  expect(() => parseArgs(["notes", "list", "--query", "--json"])).toThrow("--query needs a value")
  expect(() => parseArgs(["notes", "list", "--query", "--dry-run"])).toThrow("--query needs a value")
  expect(() => parseArgs(["notes", "list", "--query", "--facet", "x"])).toThrow("--query needs a value")
})

test("values that merely look like flags or numbers are still accepted", () => {
  expect(parseArgs(["media", "gain", "a.mkv", "-6", "--track", "1"]).values.track).toEqual(["1"])
  expect(parseArgs(["media", "normalize", "a.mkv", "--target", "-16"]).values.target).toEqual(["-16"])
  expect(parseArgs(["want", "add", "x", "--set", "name=--json"]).values.set).toEqual(["name=--json"])
  expect(parseArgs(["notes", "list", "--query=--json"]).values.query).toEqual(["--json"])
})
