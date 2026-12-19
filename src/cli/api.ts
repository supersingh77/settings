import { hostname } from "node:os"
import { realEnv } from "../runtime/env"
import type { ApiResult, Io } from "./ctx"
import { parseArgs, verbName } from "./args"
import { run } from "./run"
import { verbNamed } from "./verbs"

let queue: Promise<unknown> = Promise.resolve()

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export function writes(argv: readonly string[]): boolean {
  try {
    const args = parseArgs(argv)
    if (args.help) return false
    const verb = verbNamed(verbName(args))
    return verb !== undefined && verb.mutates !== "no"
  } catch {
    return false
  }
}

async function execute(root: string, argv: readonly string[]): Promise<ApiResult> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    stdin: async () => "",
    now: () => new Date(),
    hostname,
  }
  const code = await run(argv, { root, io, env: realEnv(root, io.err), policy: "web" })
  const text = out.join("\n")
  return { code, data: argv.includes("--json") ? parseJson(text) : undefined, out: text, err: err.join("\n") }
}

export function runArgv(root: string, argv: readonly string[]): Promise<ApiResult> {
  if (!writes(argv)) return execute(root, argv)
  const next = queue.then(() => execute(root, argv))
  queue = next.catch(() => undefined)
  return next
}
