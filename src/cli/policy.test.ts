import { expect, test } from "bun:test"
import { realEnv } from "../runtime/env"
import { findRoot } from "../runtime/files"
import { parseArgs } from "./args"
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
      expect([verb.name, policy, refusal(policy, verb, { dryRun: false, positional: [] }) !== undefined]).toEqual([verb.name, policy, wanted])
      expect(refusal(policy, verb, { dryRun: true, positional: [] })).toBeUndefined()
    }
    expect(refusal("open", verb, { dryRun: false, positional: [] })).toBeUndefined()
  }
})

test("an agent session may measure media but not convert it", async () => {
  const media = verbs.find((verb) => verb.name === "media")
  if (media === undefined) throw new Error("media verb is missing")
  expect(refusal("agent", media, parseArgs(["media", "levels", "a.wav"]))).toBeUndefined()
  expect(refusal("web", media, parseArgs(["media", "mic"]))).toBeUndefined()
  expect(refusal("agent", media, parseArgs(["media", "extract", "a.mkv"]))).toContain("--dry-run")
  expect(await run(["media", "levels", "no-such-file.wav"], { root, io: sink([], []), env: realEnv(root, () => {}), policy: "agent" })).toBe(3)
  expect(await run(["media", "extract", "no-such-file.mkv"], { root, io: sink([], []), env: realEnv(root, () => {}), policy: "agent" })).toBe(2)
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
