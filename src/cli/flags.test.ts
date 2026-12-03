import { expect, test } from "bun:test"
import { UsageError } from "../core/errors"
import { parseArgs } from "./args"
import { BOOLEAN_FLAGS, VALUE_FLAGS, booleanKeys, flagDocs } from "./flags"
import { catalog } from "./verbs"

test("every registered flag parses and nothing else does", () => {
  for (const key of booleanKeys) {
    for (const name of BOOLEAN_FLAGS[key].names) expect(parseArgs([name])[key]).toBe(true)
  }
  for (const name of Object.keys(VALUE_FLAGS)) {
    expect(parseArgs([`--${name}`, "x"]).values[name]).toEqual(["x"])
    expect(parseArgs([`--${name}=a=b`]).values[name]).toEqual(["a=b"])
  }
  expect(() => parseArgs(["--constructor", "x"])).toThrow(UsageError)
  expect(() => parseArgs(["--nope"])).toThrow(UsageError)
  expect(() => parseArgs(["--facet"])).toThrow("needs a value")
})

test("describe documents every registered flag and no other", () => {
  const documented = Object.keys(flagDocs()).sort()
  const registered = [
    ...booleanKeys.map((key) => BOOLEAN_FLAGS[key].names[0]),
    ...Object.keys(VALUE_FLAGS).map((name) => `--${name}`),
  ].sort()
  expect(documented).toEqual(registered)
  expect(Object.values(flagDocs()).every((about) => about.length > 0)).toBe(true)
})

test("every flag named in a verb's usage text is registered", () => {
  const known = new Set(Object.keys(flagDocs()))
  for (const verb of catalog) {
    for (const flag of verb.usage.match(/--[a-z][a-z-]*/g) ?? []) {
      expect([verb.name, flag, known.has(flag)]).toEqual([verb.name, flag, true])
    }
  }
})
