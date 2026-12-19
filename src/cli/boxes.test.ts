import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { realEnv } from "../runtime/env"
import type { Io } from "./ctx"
import { run } from "./run"

let dir: string
let out: string[]
let err: string[]

function io(): Io {
  return {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    stdin: async () => "stdin body",
    now: () => new Date("2026-11-25T04:12:00Z"),
    hostname: () => "toyhost",
  }
}

async function exec(...argv: string[]): Promise<number> {
  out = []
  err = []
  return run(argv, { root: dir, io: io(), env: realEnv(dir, () => {}) })
}

async function git(...argv: string[]): Promise<void> {
  const proc = Bun.spawn(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...argv], { cwd: dir, stdout: "ignore", stderr: "ignore" })
  expect(await proc.exited).toBe(0)
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "dev-box-"))
  await writeFile(join(dir, "package.json"), '{"name":"settings"}')
  await writeFile(join(dir, ".gitignore"), "/mail/inbox/*\n/mail/outbox/*\n")
  await mkdir(join(dir, "mail/inbox"), { recursive: true })
  await mkdir(join(dir, "mail/outbox"), { recursive: true })
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

test("outbox put refuses a missing target, a bad slug and an unknown kind", async () => {
  expect(await exec("outbox", "put", "--subject", "hello")).toBe(2)
  expect(await exec("outbox", "put", "--to", "desktop", "--subject", "Hello World")).toBe(2)
  expect(await exec("outbox", "put", "--to", "desktop", "--subject", "../escape")).toBe(2)
  expect(await exec("outbox", "put", "--to", "desktop", "--subject", "hello", "--kind", "shout")).not.toBe(0)
  expect(await readdir(join(dir, "mail/outbox"))).toEqual([])
})

test("outbox put prefers --body over stdin and defaults the sender to the host", async () => {
  expect(await exec("outbox", "put", "--to", "desktop", "--subject", "hello", "--body", "inline", "--json")).toBe(0)
  const { id } = JSON.parse(out[0] ?? "")
  expect(await exec("outbox", "show", id, "--json")).toBe(0)
  const shown = JSON.parse(out[0] ?? "")
  expect(shown.body).toBe("inline\n")
  expect(shown.head.from).toBe("toyhost")
})

test("show and ack match by full name or by name without extension, never by prefix", async () => {
  await writeFile(join(dir, "mail/inbox/a.md"), "---\nfrom: x\nto: y\nkind: note\nrefs: \n---\n\nhi\n")
  await writeFile(join(dir, "mail/inbox/ab.md"), "---\nfrom: x\nto: y\nkind: note\nrefs: \n---\n\nhi\n")
  expect(await exec("inbox", "show", "a")).toBe(0)
  expect(await exec("inbox", "show", "a.md")).toBe(0)
  expect(await exec("inbox", "show", "missing")).toBe(3)
  expect(await exec("inbox", "ack", "a")).toBe(0)
  expect(await readdir(join(dir, "mail/inbox"))).toEqual(["ab.md"])
})

test("a message with broken front matter is listed as unreadable and still shows as text", async () => {
  await writeFile(join(dir, "mail/inbox/broken.md"), "no front matter\n")
  expect(await exec("inbox", "list", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "").entries).toEqual([{ name: "broken.md", kind: "unreadable" }])
  expect(await exec("inbox", "show", "broken", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "").text).toBe("no front matter\n")
})

test("the inbox has no put or source action", async () => {
  expect(await exec("inbox", "put", "--to", "a", "--subject", "b")).toBe(2)
  expect(await exec("inbox", "source")).toBe(2)
})

test("outbox source outside a git checkout is a precondition failure", async () => {
  expect(await exec("outbox", "source", "--dry-run")).toBe(3)
})

test("outbox source dry-run names the archive without writing it", async () => {
  await git("init", "-q")
  await git("add", "-A")
  await git("commit", "-q", "-m", "init")
  expect(await exec("outbox", "source", "--dry-run", "--json")).toBe(0)
  const data = JSON.parse(out[0] ?? "")
  expect(data.target).toMatch(/^mail\/outbox\/dev-box-[A-Za-z0-9]+-[0-9a-f]+-20261125\.zip$/)
  expect(data.argv.slice(0, 3)).toEqual(["git", "archive", "HEAD"])
  expect((await readdir(join(dir, "mail/outbox"))).length).toBe(0)
})

test("outbox source writes a named archive and warns about uncommitted work", async () => {
  await git("init", "-q")
  await git("add", "-A")
  await git("commit", "-q", "-m", "init")
  expect(await exec("outbox", "source", "snapshot", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "")).toEqual({ target: "mail/outbox/snapshot.zip", uncommitted: 0 })
  expect(err.join("\n")).not.toContain("warning")
  await writeFile(join(dir, "package.json"), '{"name":"settings","x":1}')
  expect(await exec("outbox", "source", "dirty", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "").uncommitted).toBe(1)
  expect(err.join("\n")).toContain("warning: 1 uncommitted change(s)")
  expect(await readdir(join(dir, "mail/outbox"))).toEqual(["dirty.zip", "snapshot.zip"])
})

test("outbox source rejects an archive name that could leave the folder", async () => {
  await git("init", "-q")
  await git("add", "-A")
  await git("commit", "-q", "-m", "init")
  expect(await exec("outbox", "source", "../evil")).not.toBe(0)
  expect(await readdir(join(dir, "mail/outbox"))).toEqual([])
})
