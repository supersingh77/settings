import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, symlink, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { realEnv } from "../runtime/env"
import type { Io } from "./ctx"
import { run } from "./run"

let dir: string
let home: string
let out: string[]
let err: string[]
const saved = { HOME: process.env.DEV_HOME, EXE: process.env.DSH_NODE_EXECUTABLE, CLI: process.env.DSH_INSTALL_DIR, PORT: process.env.DSH_PORT }

function io(): Io {
  return {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    stdin: async () => "",
    now: () => new Date("2026-11-25T04:12:00Z"),
    hostname: () => "toyhost",
  }
}

async function exec(...argv: string[]): Promise<number> {
  out = []
  err = []
  return run(argv, { root: dir, io: io(), env: realEnv(dir, () => {}) })
}

function restore(key: "DEV_HOME" | "DSH_NODE_EXECUTABLE" | "DSH_INSTALL_DIR" | "DSH_PORT", value: string | undefined): void {
  if (value === undefined) delete process.env[key]
  else process.env[key] = value
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "dev-root-"))
  home = await mkdtemp(join(tmpdir(), "dev-home-"))
  await writeFile(join(dir, "package.json"), '{"name":"settings"}')
  process.env.DEV_HOME = home
  const probe = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } })
  process.env.DSH_PORT = String(probe.port)
  probe.stop(true)
})

afterEach(async () => {
  restore("DEV_HOME", saved.HOME)
  restore("DSH_NODE_EXECUTABLE", saved.EXE)
  restore("DSH_INSTALL_DIR", saved.CLI)
  restore("DSH_PORT", saved.PORT)
  await rm(dir, { recursive: true, force: true })
  await rm(home, { recursive: true, force: true })
})

test("shell installs the hooks once and a second run changes nothing", async () => {
  await writeFile(join(home, ".bashrc"), "alias ll='ls -l'\n")
  await writeFile(join(home, ".bash_profile"), "export A=1\n")
  expect(await exec("shell", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "").changes).toHaveLength(2)
  const bashrc = await readFile(join(home, ".bashrc"), "utf8")
  expect(bashrc.startsWith("alias ll='ls -l'\n")).toBe(true)
  expect(bashrc).toContain("SETTINGS_ROOT=")
  expect(await readFile(join(home, ".bash_profile"), "utf8")).toContain("source ~/.bashrc")
  expect(await exec("shell", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "").changes).toEqual([])
  expect(await readFile(join(home, ".bashrc"), "utf8")).toBe(bashrc)
})

test("shell --dry-run reports the edits without writing them", async () => {
  await writeFile(join(home, ".bashrc"), "alias ll='ls -l'\n")
  expect(await exec("shell", "--dry-run", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "")).toEqual({ dryRun: true, changes: [`would update ${join(home, ".bashrc")}`] })
  expect(await readFile(join(home, ".bashrc"), "utf8")).toBe("alias ll='ls -l'\n")
})

test("shell creates a missing .bashrc but leaves a missing .bash_profile alone", async () => {
  expect(await exec("shell")).toBe(0)
  expect(await readFile(join(home, ".bashrc"), "utf8")).toContain("SETTINGS_ROOT=")
  await expect(readFile(join(home, ".bash_profile"), "utf8")).rejects.toThrow()
})

test("shell fails clearly when .bashrc cannot be read as a file", async () => {
  await mkdir(join(home, ".bashrc"))
  expect(await exec("shell")).toBe(5)
})

test("shell removes only retired links that point into the old scripts", async () => {
  const bin = join(home, ".local/bin")
  await mkdir(bin, { recursive: true })
  try {
    await symlink("/x/device/fedora-laptop/scripts/update-system", join(bin, "update-system"))
    await symlink("/x/elsewhere/update-uad", join(bin, "update-uad"))
  } catch (error) {
    if ((error as { code?: string }).code === "EPERM") return
    throw error
  }
  expect(await exec("shell", "--json")).toBe(0)
  const changes: string[] = JSON.parse(out[0] ?? "").changes
  expect(changes.some((line) => line.includes("update-system"))).toBe(true)
  expect(changes.some((line) => line.includes("update-uad"))).toBe(false)
})

test("dsh start --dry-run reports a live pid file as already running", async () => {
  process.env.DSH_NODE_EXECUTABLE = process.execPath
  process.env.DSH_INSTALL_DIR = home
  const state = join(home, ".local/share/dsh")
  await mkdir(state, { recursive: true })
  await writeFile(join(state, "dsh.pid"), `${process.pid}\n`)
  await writeFile(join(state, "dsh.log"), "dsh web: http://127.0.0.1:3080/?token=abc\n")
  expect(await exec("dsh", "--dry-run", "--json")).toBe(0)
  const data = JSON.parse(out[0] ?? "")
  expect(data.running).toBe(true)
  expect(data.pid).toBe(process.pid)
  expect(data.url).toContain("token=abc")
})

test("dsh ignores a pid file written before the last boot", async () => {
  process.env.DSH_NODE_EXECUTABLE = process.execPath
  process.env.DSH_INSTALL_DIR = home
  const state = join(home, ".local/share/dsh")
  await mkdir(state, { recursive: true })
  const pidFile = join(state, "dsh.pid")
  await writeFile(pidFile, `${process.pid}\n`)
  await utimes(pidFile, new Date(0), new Date(0))
  expect(await exec("dsh", "--dry-run", "--json")).toBe(0)
  const data = JSON.parse(out[0] ?? "")
  expect(data.running).toBeUndefined()
  expect(data.dryRun).toBe(true)
  expect(await exec("dsh", "stop", "--dry-run", "--json")).toBe(0)
  expect(JSON.parse(out[0] ?? "").running).toBeUndefined()
})

test("dsh rejects unknown actions and extra arguments", async () => {
  expect(await exec("dsh", "restart")).toBe(2)
  expect(await exec("dsh", "start", "now")).toBe(2)
})
