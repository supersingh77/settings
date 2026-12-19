import { stat } from "node:fs/promises"
import { PreconditionError } from "../core/errors"
import type { RunResult } from "../core/facet"
import { ffmpegArgv } from "../runtime/media"
import type { Ctx } from "./ctx"

export async function fileProblem(path: string): Promise<string | undefined> {
  const info = await stat(path).catch(() => null)
  if (info === null) return `not found: ${path}`
  return info.isFile() ? undefined : `not a file: ${path}`
}

export async function requireFile(path: string): Promise<void> {
  const problem = await fileProblem(path)
  if (problem !== undefined) throw new PreconditionError(problem)
}

export function failureDetail(result: RunResult): string {
  return result.err.trim() || `ffmpeg exited ${result.code}`
}

export async function runOrFail(ctx: Ctx, argv: readonly string[], what: string): Promise<RunResult> {
  const result = await ctx.env.run({ argv: ffmpegArgv(argv) })
  if (result.code !== 0) throw new PreconditionError(`${what}: ${failureDetail(result)}`)
  return result
}
