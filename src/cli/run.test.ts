import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { realEnv } from "../runtime/env"
import type { Io } from "./ctx"
import { run } from "./run"
import { verbs } from "./verbs"

const repoRoot = join(import.meta.dir, "..", "..")
const DEVICE = '{"id":"toybox","platform":"linux","match":{"hostname":"toyhost"},"facets":["toy"],"ignore":[]}'
let dir: string
let out: string[]
let err: string[]

function io(): Io {
  return {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    stdin: async () => "from stdin",
    now: () => new Date("2026-11-25T04:12:00Z"),
    hostname: () => "toyhost",
  }
}

async function exec(root: string, ...argv: string[]): Promise<number> {
  out = []
  err = []
  return run(argv, { root, io: io(), env: realEnv(root, () => {}) })
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "dev-"))
  await mkdir(join(dir, "data/devices/toybox"), { recursive: true })
  await mkdir(join(dir, "mail/inbox"), { recursive: true })
  await writeFile(join(dir, "data/devices/toybox/device.json"), DEVICE)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

test("describe --json lists every verb with usage and the exit codes", async () => {
  expect(await exec(repoRoot, "describe", "--json")).toBe(0)
  expect(out.length).toBe(1)
  const data = JSON.parse(out[0] ?? "")
  expect(data.verbs.map((v: { name: string }) => v.name)).toEqual(verbs.map((v) => v.name))
  expect(data.verbs.every((v: { usage: string }) => v.usage.length > 0)).toBe(true)
  expect(Object.keys(data.exit)).toEqual(["0", "1", "2", "3", "4", "5"])
  expect(data.schemas.item.properties.id).toBeDefined()
})

test("the repo passes its own check", async () => {
  expect(await exec(repoRoot, "check")).toBe(0)
})

test("usage errors exit 2 and --json reports them as one document", async () => {
  expect(await exec(dir, "nope")).toBe(2)
  expect(await exec(dir, "check", "--bogus")).toBe(2)
  expect(await exec(dir, "nope", "--json")).toBe(2)
  expect(JSON.parse(out[0] ?? "").code).toBe(2)
})

test("a malformed command reports the verb's own usage line", async () => {
  for (const name of ["fixtures", "want", "outbox", "devices"]) {
    err.length = 0
    expect(await exec(dir, name, "bogus")).toBe(2)
    expect(err.at(-1)).toBe(`usage: ${verbs.find((verb) => verb.name === name)?.usage}`)
  }
})

test("media mix dry-run accepts repeated track gains and previews the command", async () => {
  expect(await exec(dir, "media", "mix", "clip.mkv", "--track", "0=-5", "--track", "1=2", "--offset", "1=-62", "--drift", "1=5", "--dry-run")).toBe(0)
  expect(out[0]).toContain("[0:a:0]volume=-5dB")
  expect(out[0]).toContain("[0:a:1]atempo=1.000005,atrim=start=0.062000")
  expect(out[0]).toContain("volume=2dB")
  expect(out[0]).toContain("-c:v copy")
  expect(out[0]).toContain("clip_mixed.mp4")
})

test("media rejects flags that belong to another subcommand", async () => {
  expect(await exec(dir, "media", "extract", "clip.mkv", "--track", "0=-5", "--dry-run")).toBe(2)
  expect(err.at(-1)).toBe("media extract does not take --track")
  expect(await exec(dir, "media", "levels", "clip.wav", "--seconds", "3", "--dry-run")).toBe(2)
  expect(err.at(-1)).toBe("media levels does not take --seconds")
  expect(await exec(dir, "media", "mic", "--offset", "0=-5", "--dry-run")).toBe(2)
})

test("media reports a missing input before it runs ffmpeg", async () => {
  expect(await exec(dir, "media", "extract", "gone.mkv")).toBe(3)
  expect(err.at(-1)).toBe("not found: gone.mkv")
  expect(await exec(dir, "media", "remux", "gone.mkv", "gone.m4a")).toBe(3)
  expect(await exec(dir, "media", "join", "gone-a.mkv", "gone-b.mkv")).toBe(3)
  expect(err.at(-1)).toBe("not found: gone-a.mkv")
  expect(await exec(dir, "media", "mix", "gone.mkv", "--track", "0=-5", "--track", "1=2")).toBe(3)
})

test("media dry-run previews a command even when the input is absent", async () => {
  expect(await exec(dir, "media", "extract", "gone.mkv", "--dry-run")).toBe(0)
  expect(out[0]).toContain("-y")
})

test("a host that matches no device is a precondition failure", async () => {
  await rm(join(dir, "data/devices/toybox/device.json"))
  expect(await exec(dir, "drift")).toBe(3)
})

test("want add and rm edit the state file in canonical form", async () => {
  expect(await exec(dir, "want", "add", "toy:b", "--facet", "toy", "--set", "value=2")).toBe(0)
  expect(await exec(dir, "want", "add", "toy:a", "--facet", "toy", "--set", "on=true")).toBe(0)
  const path = join(dir, "data/devices/toybox/state/toy.jsonl")
  expect(await readFile(path, "utf8")).toBe(
    '{"id":"toy:a","a":{"on":true}}\n{"id":"toy:b","a":{"value":2}}\n',
  )
  expect(await exec(dir, "want", "rm", "toy:a")).toBe(0)
  expect(await readFile(path, "utf8")).toBe('{"id":"toy:b","a":{"value":2}}\n')
  expect(await exec(dir, "want", "rm", "toy:a")).toBe(3)
})

test("outbox put, show and ack round trip a message", async () => {
  const put = ["outbox", "put", "--to", "desktop", "--subject", "hello", "--ref", "toy:a"]
  expect(await exec(dir, ...put)).toBe(0)
  const name = "20261125T041200Z-hello"
  const text = await readFile(join(dir, "mail/outbox", `${name}.md`), "utf8")
  expect(text).toBe("---\nfrom: toyhost\nto: desktop\nkind: note\nrefs: toy:a\n---\n\nfrom stdin\n")
  expect(await exec(dir, "outbox", "list", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "").entries[0].to).toBe("desktop")
  expect(await exec(dir, "outbox", "ack", name)).toBe(0)
  expect(await readdir(join(dir, "mail/outbox"))).toEqual([])
})

test("inbox lists non-message files by name without parsing them", async () => {
  await writeFile(join(dir, "mail/inbox/bundle.zip"), "x")
  expect(await exec(dir, "inbox", "list", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "").entries).toEqual([{ name: "bundle.zip", kind: "file" }])
})

test("the web policy refuses host-changing verbs without --dry-run", async () => {
  const deps = { root: repoRoot, io: io(), env: realEnv(repoRoot, () => {}), policy: "web" as const }
  out = []
  err = []
  expect(await run(["restore", "--json"], deps)).toBe(2)
  expect(err.join("\n")).toContain("--dry-run")
  expect(await run(["check", "--rule", "layers"], deps)).toBe(0)
})

test("read verbs list devices, state, recipes, notes and fixtures", async () => {
  expect(await exec(repoRoot, "devices", "show", "desktop", "--json")).toBe(0)
  const shown = JSON.parse(out[0] ?? "")
  expect(shown.counts.winget).toBeGreaterThan(0)
  expect(await exec(repoRoot, "state", "list", "desktop", "--facet", "winget", "--query", "git", "--json")).toBe(0)
  const listed = JSON.parse(out[0] ?? "")
  expect(listed.items.length).toBeGreaterThan(0)
  expect(listed.total).toBe(shown.counts.winget)
  expect(await exec(repoRoot, "state", "list", "desktop", "--facet", "nope")).toBe(2)
  expect(await exec(repoRoot, "recipes", "list", "--json")).toBe(0)
  expect(await exec(repoRoot, "notes", "show", "upower-battery.md", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "").note.refs.length).toBeGreaterThan(0)
  expect(await exec(repoRoot, "fixtures", "show", "windows/winget/desktop", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "").fixture.golden).not.toBe("")
  expect(await exec(repoRoot, "fixtures", "list", "--platform", "android", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "").fixtures.length).toBe(2)
})

test("update streams progress via say and reports stdout-only failures with exit code", async () => {
  const tasks = [
    { id: "first", group: "update", argv: ["tool", "one"], destructive: false },
    { id: "second", group: "update", argv: ["tool", "two"], destructive: false },
  ]
  await writeFile(join(dir, "data/devices/toybox/tasks.json"), JSON.stringify(tasks))
  const seen: { argv: string[]; stream?: boolean }[] = []
  out = []
  err = []
  const env = {
    ...realEnv(dir, (line) => err.push(line)),
    run: async (cmd: { argv: string[]; stream?: boolean }) => {
      seen.push({ argv: cmd.argv, stream: cmd.stream })
      if (cmd.argv[1] === "two") return { code: 5, out: "checking...\nNo available upgrade found.\n", err: "" }
      return { code: 0, out: "updated\n", err: "" }
    },
  }
  expect(await run(["update", "--json"], { root: dir, io: io(), env })).toBe(4)
  expect(seen.every((entry) => entry.stream === true)).toBe(true)
  expect(err.some((line) => line.includes("[1/2] first: tool one"))).toBe(true)
  expect(err.some((line) => line.includes("second: failed (exit 5: No available upgrade found.)"))).toBe(true)
  const payload = JSON.parse(out[0] ?? "")
  expect(payload.results).toEqual([
    { id: "first", code: 0, err: "" },
    { id: "second", code: 5, err: "No available upgrade found." },
  ])
})
