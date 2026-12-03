import type { Env, Repo, RunResult } from "../core/facet"
import type { Args } from "./args"

export type Io = {
  out: (line: string) => void
  err: (line: string) => void
  stdin: () => Promise<string>
  now: () => Date
  hostname: () => string
}

export type VerbInfo = {
  name: string
  usage: string
  mutates: "no" | "repo" | "host"
}

export type Ctx = {
  root: string
  args: Args
  io: Io
  env: Env
  repo: Repo
  catalog: VerbInfo[]
}

export type Outcome = { code: number; data: unknown; render: () => string }

export function outcome<D>(code: number, data: D, render: (data: D) => string): Outcome {
  return { code, data, render: () => render(data) }
}

export type ApiResult = RunResult & { data?: unknown }

export type Verb = VerbInfo & {
  run: (ctx: Ctx) => Promise<Outcome>
  readOnly?: (args: Pick<Args, "positional">) => boolean
}
