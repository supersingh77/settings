import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { Exit, WrongForm } from "../core/errors"
import type { DshStart, DshStop } from "./contract"
import { outcome, type Ctx, type Outcome, type Verb } from "./ctx"
import { renderDshStart, renderDshStop } from "./report"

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
  const started = (data: DshStart): Outcome => outcome(Exit.ok, data, renderDshStart)
  if (running) return started({ running: true, pid: running, url: URL })
  if (await portOpen(ctx)) return started({ running: true, url: URL })
  const argv = ["toolbox", "run", "-c", "fedora-toolbox-44", "sh", "-lc", TOOLBOX_CMD]
  if (ctx.args.dryRun) return started({ dryRun: true, argv, url: URL })
  await mkdir(p.dir, { recursive: true })
  const out = Bun.file(p.log)
  const proc = Bun.spawn(argv, { stdin: "ignore", stdout: out, stderr: out, detached: true })
  proc.unref()
  await writeFile(p.pid, `${proc.pid}\n`)
  return started({ pid: proc.pid, url: URL, log: p.log })
}

async function stop(ctx: Ctx): Promise<Outcome> {
  const p = paths()
  const running = await readPid(p.pid)
  const stopped = (data: DshStop): Outcome => outcome(Exit.ok, data, renderDshStop)
  if (ctx.args.dryRun) return stopped({ dryRun: true, running })
  let killed = false
  if (running) {
    try {
      process.kill(running)
      killed = true
    } catch {}
  }
  await ctx.env.run({ argv: ["pkill", "-f", "@deepseek-ai/dsh web"] })
  await rm(p.pid, { force: true })
  return stopped({ stopped: killed })
}

const dsh: Verb = {
  name: "dsh",
  usage: "dsh [start|stop] [--dry-run]",
  mutates: "host",
  run: async (ctx): Promise<Outcome> => {
    const sub = ctx.args.positional[0] ?? "start"
    if (ctx.args.positional.length > 1) throw new WrongForm()
    if (sub === "start") return start(ctx)
    if (sub === "stop") return stop(ctx)
    throw new WrongForm()
  },
}

export const dshVerbs: Verb[] = [dsh]
