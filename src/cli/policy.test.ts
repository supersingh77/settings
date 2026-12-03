import { expect, test } from "bun:test"
import { realEnv } from "../runtime/env"
import { findRoot } from "../runtime/files"
import type { Io } from "./ctx"
import { parsePolicy, refusal } from "./policy"
import { run } from "./run"
import { verbs } from "./verbs"

const root = await findRoot(process.cwd())

function sink(out: string[], err: string[]): Io {
  return { out: (line) => out.push(line), err: (line) => err.push(line), stdin: async () => "", now: () => new Date(), hostname: () => "h" }
}

test("DEV_POLICY accepts three names and rejects typos and an empty value instead of falling back to open", () => {
  expect(parsePolicy(undefined)).toBe("open")
  expect(parsePolicy("open")).toBe("open")
  expect(parsePolicy("agent")).toBe("agent")
  expect(parsePolicy("web")).toBe("web")
  expect(() => parsePolicy("agnet")).toThrow("DEV_POLICY")
  expect(() => parsePolicy("")).toThrow("an empty value")
})

test("agent and web refuse every host-changing verb without --dry-run and nothing else", () => {
  for (const verb of verbs) {
    for (const policy of ["agent", "web"] as const) {
      const wanted = verb.mutates === "host"
      expect([verb.name, policy, refusal(policy, verb, { dryRun: false }) !== undefined]).toEqual([verb.name, policy, wanted])
      expect(refusal(policy, verb, { dryRun: true })).toBeUndefined()
    }
    expect(refusal("open", verb, { dryRun: false })).toBeUndefined()
  }
})

test("an agent session cannot restore, update or run media for real", async () => {
  for (const argv of [["restore"], ["update"], ["cleanup", "--yes"], ["shell"], ["media", "extract", "x.mkv"]]) {
    const out: string[] = []
    const err: string[] = []
    const code = await run(argv, { root, io: sink(out, err), env: realEnv(root, () => {}), policy: "agent" })
    expect([argv[0], code]).toEqual([argv[0], 2])
    expect(err.join("\n")).toContain("an agent session only runs it with --dry-run")
  }
})

test("describe documents DEV_POLICY", async () => {
  const out: string[] = []
  await run(["describe", "--json"], { root, io: sink(out, []), env: realEnv(root, () => {}) })
  expect(JSON.parse(out[0] ?? "").env.DEV_POLICY).toContain("agent")
})
