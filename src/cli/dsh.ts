import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { Exit, UsageError } from "../core/errors"
import type { Ctx, Outcome, Verb } from "./ctx"

const URL = "http://127.0.0.1:3080/"
const TOOLBOX_CMD = "npx --yes @deepseek-ai/dsh web --no-open --port 3080"

function paths() {
  const dir = join(homedir(), ".local/share/dsh")
  return { dir, log: join(dir, "dsh.log"), pid: join(dir, "dsh.pid") }
}

async function readPid(path: string): Promise<number | undefined> {
  try {
    const pid = Number((await readFile(path, "utf8")).trim())
    if (!Number.isInteger(pid) || pid <= 0) return undefined
    process.kill(pid, 0)
    return pid
  } catch {
    return undefined
  }
}

async function portOpen(ctx: Ctx): Promise<boolean> {
  const res = await ctx.env.run({ argv: ["ss", "-ltn"] })
  return res.code === 0 && res.out.includes(":3080")
}

async function start(ctx: Ctx): Promise<Outcome> {
  const p = paths()
  const running = await readPid(p.pid)
  if (running) return { code: Exit.ok, data: { running: true, pid: running, url: URL }, text: `already running (PID ${running}) at ${URL}` }
  if (await portOpen(ctx)) return { code: Exit.ok, data: { running: true, url: URL }, text: `already running at ${URL}` }
  const argv = ["toolbox", "run", "-c", "fedora-toolbox-44", "sh", "-lc", TOOLBOX_CMD]
  if (ctx.args.dryRun) return { code: Exit.ok, data: { dryRun: true, argv, url: URL }, text: argv.join(" ") }
  await mkdir(p.dir, { recursive: true })
  const out = Bun.file(p.log)
  const proc = Bun.spawn(argv, { stdin: "ignore", stdout: out, stderr: out, detached: true })
  proc.unref()
  await writeFile(p.pid, `${proc.pid}\n`)
  return { code: Exit.ok, data: { pid: proc.pid, url: URL, log: p.log }, text: `started DeepSeek Harness (PID ${proc.pid}) at ${URL}` }
}

async function stop(ctx: Ctx): Promise<Outcome> {
  const p = paths()
  const running = await readPid(p.pid)
  if (ctx.args.dryRun) return { code: Exit.ok, data: { dryRun: true, running }, text: running ? `would stop PID ${running}` : "would stop dsh" }
  let stopped = false
  if (running) {
    try {
      process.kill(running)
      stopped = true
    } catch {}
  }
  await ctx.env.run({ argv: ["pkill", "-f", "@deepseek-ai/dsh web"] })
  await rm(p.pid, { force: true })
  return { code: Exit.ok, data: { stopped }, text: stopped ? "stopped DeepSeek Harness" : "DeepSeek Harness was not running" }
}

const dsh: Verb = {
  name: "dsh",
  usage: "dsh [start|stop] [--dry-run]",
  mutates: "host",
  run: async (ctx): Promise<Outcome> => {
    const sub = ctx.args.positional[0] ?? "start"
    if (ctx.args.positional.length > 1) throw new UsageError(dsh.usage)
    if (sub === "start") return start(ctx)
    if (sub === "stop") return stop(ctx)
    throw new UsageError(dsh.usage)
  },
}

export const dshVerbs: Verb[] = [dsh]
