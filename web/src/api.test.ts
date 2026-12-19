import { afterEach, expect, test } from "bun:test"
import { api, formatRecord } from "./api"
import { tokenize } from "./components/ConsoleView"
import { verbs } from "./verbs"

const realFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = realFetch
})

function respond(body: unknown, init?: ResponseInit): void {
  globalThis.fetch = (async () => Response.json(body, init)) as unknown as typeof fetch
}

test("a stopped server becomes an exit 5 result instead of a thrown error", async () => {
  globalThis.fetch = (async () => {
    throw new TypeError("fetch failed")
  }) as unknown as typeof fetch
  const result = await api.run(["describe"])
  expect(result.code).toBe(5)
  expect(result.err).toContain("cannot reach the console server")
})

test("a rejected request reports the server's error text", async () => {
  respond({ error: "forbidden" }, { status: 403 })
  expect(await api.run(["check"])).toEqual({ code: 5, out: "", err: "forbidden" })
})

test("a malformed success body is reported, not trusted", async () => {
  respond({ nope: true })
  expect((await api.run(["check"])).err).toBe("unexpected response from /api/run")
})

test("typed calls throw the verb's own error and flag schema mismatches", async () => {
  respond({ code: 3, out: "", err: "unknown device x", data: undefined })
  await expect(api.device("x")).rejects.toThrow("unknown device x")
  respond({ code: 0, out: "", err: "", data: { wrong: 1 } })
  await expect(api.recipes()).rejects.toThrow("unexpected recipes list response")
})

test("check treats exit 1 as a result and any other nonzero exit as a failure", async () => {
  respond({ code: 1, out: "", err: "", data: { ok: false, violations: [], files: 0 } })
  await expect(api.check()).resolves.toBeDefined()
  respond({ code: 2, out: "", err: "bad flag" })
  await expect(api.check()).rejects.toThrow("bad flag")
})

test("verb builders keep values separate from flags", () => {
  expect(verbs.state("desktop", "winget", "  git ", "all")).toEqual(["state", "list", "desktop", "--facet", "winget", "--query", "git", "--json"])
  expect(verbs.state("desktop", "winget", "", "observed")).toEqual(["state", "list", "desktop", "--facet", "winget", "--only", "observed", "--json"])
  expect(verbs.deviceAction("drift", "desktop")).toEqual(["drift", "desktop"])
  expect(verbs.deviceAction("restore", "desktop")).toEqual(["restore", "desktop", "--dry-run"])
  expect(verbs.mail.source("  ")).toEqual(["outbox", "source", "--json"])
  expect(verbs.want.add("d", "f", "f:x", ["a=1", "b=2"]).filter((word) => word === "--set")).toHaveLength(2)
})

test("every device or mail action the console offers is a dry run or a repo write", () => {
  for (const argv of [verbs.preview("update", "d"), verbs.preview("cleanup", "d"), verbs.deviceAction("restore", "d"), verbs.deviceAction("capture", "d")]) {
    expect(argv).toContain("--dry-run")
  }
})

test("the console tokenizer honors quotes and empty quoted words", () => {
  expect(tokenize(`outbox put --to desktop --body "two words" --subject 'x'`)).toEqual([
    "outbox", "put", "--to", "desktop", "--body", "two words", "--subject", "x",
  ])
  expect(tokenize(`want add "" --facet f`)).toEqual(["want", "add", "", "--facet", "f"])
})

test("formatRecord joins lists and tolerates a missing record", () => {
  expect(formatRecord(undefined)).toBe("")
  expect(formatRecord({ a: 1, b: ["x", "y"], c: true })).toBe("a=1  b=x,y  c=true")
})
