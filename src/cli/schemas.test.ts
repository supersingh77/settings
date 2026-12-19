import { expect, test } from "bun:test"
import { realEnv } from "../runtime/env"
import { findRoot } from "../runtime/files"
import type { Io } from "./ctx"
import { run } from "./run"
import { webSchemas, type WebVerb } from "./schemas"

const root = await findRoot(process.cwd())

async function payload(verb: WebVerb, ...argv: string[]): Promise<unknown> {
  const lines: string[] = []
  const io: Io = { out: (line) => lines.push(line), err: () => {}, stdin: async () => "", now: () => new Date(), hostname: () => "testhost" }
  await run([...argv, "--json"], { root, io, env: realEnv(root, () => {}), policy: "web" })
  const data: unknown = JSON.parse(lines.join("\n"))
  const parsed = webSchemas[verb].safeParse(data)
  if (!parsed.success) throw new Error(`${verb}: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}`)
  return parsed.data
}

test("every payload the web console reads matches its schema on real repo data", async () => {
  const described = (await payload("describe", "describe")) as { devices: { id: string }[] }
  const device = described.devices[0]?.id ?? ""
  const shown = (await payload("devices show", "devices", "show", device)) as { device: { facets: string[] } }
  const facet = shown.device.facets[0] ?? ""
  await payload("check", "check")
  expect(((await payload("state list", "state", "list", device, "--facet", facet)) as { device: string }).device).toBe(device)
  const recipes = (await payload("recipes list", "recipes", "list")) as { recipes: string[] }
  await payload("recipes show", "recipes", "show", recipes.recipes[0] ?? "")
  const fixtures = (await payload("fixtures list", "fixtures", "list")) as { fixtures: { platform: string; facet: string; name: string }[] }
  const fixture = fixtures.fixtures[0]
  await payload("fixtures show", "fixtures", "show", `${fixture?.platform}/${fixture?.facet}/${fixture?.name}`)
  const notes = (await payload("notes list", "notes", "list")) as { notes: { path: string }[] }
  await payload("notes show", "notes", "show", notes.notes[0]?.path ?? "")
  await payload("box list", "inbox", "list")
  await payload("box list", "outbox", "list")
})

test("schemas reject payloads with the wrong shape", () => {
  expect(webSchemas.check.safeParse({ files: "3", violations: [] }).success).toBe(false)
  expect(webSchemas["recipes list"].safeParse({ recipes: [1] }).success).toBe(false)
  expect(webSchemas["notes show"].safeParse({ note: { path: "a", title: "b", refs: [] } }).success).toBe(false)
  expect(webSchemas["box list"].safeParse({ entries: [{ name: "a", kind: "bogus" }] }).success).toBe(false)
})

test("mail messages with and without a parsed head are accepted", () => {
  const head = { id: "20261219T000000Z-hi", from: "desktop", to: "laptop", kind: "note", refs: [] }
  expect(webSchemas["box show"].safeParse({ name: "a.md", text: "raw", head, body: "hi" }).success).toBe(true)
  expect(webSchemas["box show"].safeParse({ name: "a.md", text: "raw" }).success).toBe(true)
  expect(webSchemas["box show"].safeParse({ name: "a.md", text: "raw", head: { ...head, kind: "x" } }).success).toBe(false)
})
