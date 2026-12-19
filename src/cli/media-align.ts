import { mkdtemp, readFile, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { alignEnvelopes, envelopeCommand, rmsEnvelope } from "../core/media-align"
import { Exit, PreconditionError, UsageError } from "../core/errors"
import { ffmpegArgv } from "../runtime/media"
import type { AlignData } from "./contract"
import { outcome, type Ctx, type Outcome } from "./ctx"
import { renderAlign } from "./report"

function trackPair(ctx: Ctx): [number, number] {
  const values = ctx.args.values.track ?? []
  if (values.length !== 2) throw new UsageError("media align needs two --track values")
  const parsed = values.map((value) => {
    if (!/^\d+$/.test(value)) throw new UsageError(`--track needs an audio index, not ${value}`)
    return Number(value)
  })
  const [ref, target] = parsed
  if (ref === undefined || target === undefined || ref === target) {
    throw new UsageError("media align cannot repeat an audio index")
  }
  return [ref, target]
}

function toFloat32(bytes: Buffer): Float32Array {
  const count = Math.floor(bytes.byteLength / 4)
  return new Float32Array(bytes.buffer, bytes.byteOffset, count)
}

export async function readEnvelope(ctx: Ctx, file: string, track: number, dir: string, name: string): Promise<Float32Array> {
  const outPath = join(dir, name)
  const argv = ffmpegArgv(envelopeCommand(file, track, outPath))
  const res = await ctx.env.run({ argv })
  if (res.code !== 0) {
    const detail = res.err.trim() || `ffmpeg exited ${res.code}`
    throw new PreconditionError(`cannot read track ${track}: ${detail}`)
  }
  return rmsEnvelope(toFloat32(await readFile(outPath)))
}

export async function measureAlign(ctx: Ctx, file: string): Promise<Outcome> {
  const [refTrack, targetTrack] = trackPair(ctx)
  if (ctx.args.dryRun) {
    const argvs = [
      ffmpegArgv(envelopeCommand(file, refTrack, "<tmp-ref.f32>")),
      ffmpegArgv(envelopeCommand(file, targetTrack, "<tmp-target.f32>")),
    ]
    const data: AlignData = { dryRun: true, file, refTrack, targetTrack, argvs }
    return outcome(Exit.ok, data, renderAlign)
  }
  const info = await stat(file).catch(() => null)
  if (info === null) throw new PreconditionError(`not found: ${file}`)
  if (!info.isFile()) throw new PreconditionError(`not a file: ${file}`)
  const dir = await mkdtemp(join(tmpdir(), "dev-align-"))
  try {
    const [refEnv, targetEnv] = await Promise.all([
      readEnvelope(ctx, file, refTrack, dir, "ref.f32"),
      readEnvelope(ctx, file, targetTrack, dir, "target.f32"),
    ])
    const result = alignEnvelopes(refEnv, targetEnv)
    const data: AlignData = { file, refTrack, targetTrack, ...result }
    return outcome(Exit.ok, data, renderAlign)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
