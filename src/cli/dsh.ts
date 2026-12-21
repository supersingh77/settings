import { existsSync } from "node:fs"
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises"
import { connect } from "node:net"
import { uptime } from "node:os"
import { join } from "node:path"
import { Exit, PreconditionError, WrongForm } from "../core/errors"
import type { DshStart, DshStop } from "./contract"
import { outcome, type Ctx, type Outcome, type Verb } from "./ctx"
import { renderDshStart, renderDshStop } from "./report"
import { home } from "../runtime/home"

const PORT = Number(process.env.DSH_PORT ?? 3080)
const START_TIMEOUT_MS = 30_000
const URL_LINE = /dsh web:\s*(https?:\/\/\S+)/
const NOT_INSTALLED =
  "DeepSeek Harness is not installed: set DSH_NODE_EXECUTABLE and DSH_INSTALL_DIR, install the desktop app, or put dsh on PATH"

type Launch = { argv: string[]; env: Record<string, string> }

function paths() {
  const dir = join(home(), ".local/share/dsh")
  return { dir, log: join(dir, "dsh.log"), pid: join(dir, "dsh.pid") }
}

const baseUrl = (): string => `http://127.0.0.1:${PORT}/`

function desktopExe(): string | undefined {
  const fromEnv = process.env.DSH_NODE_EXECUTABLE
  if (fromEnv) return fromEnv
  const local = process.env.LOCALAPPDATA
  return local ? join(local, "Programs", "DeepSeek Harness", "DeepSeek Harness.exe") : undefined
}

function desktopCli(): string | undefined {
  const fromEnv = process.env.DSH_INSTALL_DIR
  if (fromEnv) return fromEnv
  const exe = desktopExe()
  return exe ? join(exe, "..", "resources", "app.asar", "dsh", "node_modules", "@deepseek-ai", "dsh") : undefined
}

function resolveLaunch(): Launch {
  const exe = desktopExe()
  const cli = desktopCli()
  const web = ["web", "--no-open", "--port", String(PORT)]
  if (exe && cli && existsSync(exe)) {
    return { argv: [exe, join(cli, "lib", "bin.js"), ...web], env: { ELECTRON_RUN_AS_NODE: "1" } }
  }
  const dsh = Bun.which("dsh")
  if (dsh) return { argv: [dsh, ...web], env: {} }
  const npx = Bun.which("npx")
  if (npx) return { argv: [npx, "--yes", "@deepseek-ai/dsh", ...web], env: {} }
  throw new PreconditionError(NOT_INSTALLED)
}

async function readPid(path: string): Promise<number | undefined> {
  try {
    const pid = Number((await readFile(path, "utf8")).trim())
    if (!Number.isInteger(pid) || pid <= 0) return undefined
    if ((await stat(path)).mtimeMs < Date.now() - uptime() * 1000) return undefined
    process.kill(pid, 0)
    return pid
  } catch {
    return undefined
  }
}

function portOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port })
    const finish = (value: boolean): void => {
      socket.destroy()
      resolve(value)
    }
    socket.setTimeout(500, () => finish(false))
    socket.once("connect", () => finish(true))
    socket.once("error", () => finish(false))
  })
}

async function storedUrl(log: string): Promise<string | undefined> {
  const text = await readFile(log, "utf8").catch(() => "")
  return URL_LINE.exec(text)?.[1]
}

async function printedUrl(log: string, ms: number): Promise<string | undefined> {
  const deadline = Date.now() + ms
  while (true) {
    const url = await storedUrl(log)
    if (url !== undefined) return url
    if (Date.now() >= deadline) return undefined
    await Bun.sleep(250)
  }
}

async function start(ctx: Ctx): Promise<Outcome> {
  const p = paths()
  const started = (data: DshStart): Outcome => outcome(Exit.ok, data, renderDshStart)
  const running = await readPid(p.pid)
  if (running) {
    const url = await storedUrl(p.log)
    return started({ running: true, pid: running, url: url ?? baseUrl(), log: p.log })
  }
  if (await portOpen(PORT)) throw new PreconditionError(`port ${PORT} is already serving; open the tokenized URL printed by that process`)
  const launch = resolveLaunch()
  if (ctx.args.dryRun) return started({ dryRun: true, argv: launch.argv, url: baseUrl() })
  await mkdir(p.dir, { recursive: true })
  await writeFile(p.log, "")
  const sink = Bun.file(p.log)
  const proc = Bun.spawn(launch.argv, {
    stdin: "ignore",
    stdout: sink,
    stderr: sink,
    env: { ...process.env, ...launch.env },
    detached: true,
  })
  proc.unref()
  await writeFile(p.pid, `${proc.pid}\n`)
  const url = await printedUrl(p.log, START_TIMEOUT_MS)
  if (url === undefined) throw new PreconditionError(`dsh started but printed no URL; see ${p.log}`)
  return started({ pid: proc.pid, url, log: p.log })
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
  if (process.platform !== "win32") await ctx.env.run({ argv: ["pkill", "-f", "@deepseek-ai/dsh web"] })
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
