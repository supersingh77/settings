import { mkdtemp, readFile, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ALIGN_RENDER_RATE, alignEnvelopes, correctedOffset, envelopeCommand, rmsEnvelope } from "../core/media-align"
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
  return rmsEnvelope(toFloat32(await readFile(outPath)), ALIGN_RENDER_RATE)
}

export function chainFilter(offsetMs: number | null, driftPpm: number | null): string {
  const parts: string[] = []
  if (driftPpm) parts.push(`atempo=${(1 + driftPpm / 1_000_000).toFixed(6)}`)
  if (offsetMs !== null && offsetMs < 0) parts.push(`atrim=start=${(Math.abs(offsetMs) / 1000).toFixed(6)}`)
  if (offsetMs !== null) parts.push("asetpts=PTS-STARTPTS")
  return parts.join(",")
}

export async function readChainedEnvelope(
  ctx: Ctx,
  file: string,
  track: number,
  dir: string,
  name: string,
  filter: string,
): Promise<Float32Array> {
  const outPath = join(dir, name)
  const argv = ffmpegArgv([
    "ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", file,
    "-map", `0:a:${track}`, "-af", filter,
    "-ac", "1", "-ar", String(ALIGN_RENDER_RATE), "-f", "f32le", outPath,
  ])
  const res = await ctx.env.run({ argv })
  if (res.code !== 0) {
    const detail = res.err.trim() || `ffmpeg exited ${res.code}`
    throw new PreconditionError(`cannot read track ${track}: ${detail}`)
  }
  return rmsEnvelope(toFloat32(await readFile(outPath)), ALIGN_RENDER_RATE)
}

export type Alignment = {
  offsetMs: number | null
  driftPpm: number | null
  correlation: number | null
  residualMs: number | null
  durationSec: number
}

export async function alignTracks(
  ctx: Ctx,
  file: string,
  refTrack: number,
  targetTrack: number,
  dir: string,
): Promise<{ alignment: Alignment; ref: Float32Array; target: Float32Array }> {
  const ref = await readEnvelope(ctx, file, refTrack, dir, `ref-${refTrack}.f32`)
  const target = await readEnvelope(ctx, file, targetTrack, dir, `target-${targetTrack}.f32`)
  const first = alignEnvelopes(ref, target)
  const plain: Alignment = {
    offsetMs: first.offsetMs,
    driftPpm: first.driftPpm,
    correlation: first.correlation,
    residualMs: null,
    durationSec: first.durationSec,
  }
  if (first.silent || first.offsetMs === null) return { alignment: plain, ref, target }
  const chained = await readChainedEnvelope(
    ctx,
    file,
    targetTrack,
    dir,
    `chained-${targetTrack}.f32`,
    chainFilter(first.offsetMs, first.driftPpm),
  )
  const chainedAlignment = alignEnvelopes(ref, chained)
  const residualMs = chainedAlignment.offsetMs === null ? null : -chainedAlignment.offsetMs
  const offsetMs = residualMs === null ? first.offsetMs : correctedOffset(first.offsetMs, residualMs)
  return {
    alignment: {
      offsetMs,
      driftPpm: first.driftPpm,
      correlation: first.correlation,
      residualMs,
      durationSec: first.durationSec,
    },
    ref,
    target,
  }
}

export async function measureAlign(ctx: Ctx, file: string): Promise<Outcome> {
  const [refTrack, targetTrack] = trackPair(ctx)
  if (ctx.args.dryRun) {
    const argvs = [
      ffmpegArgv(envelopeCommand(file, refTrack, "<tmp-ref.f32>")),
      ffmpegArgv(envelopeCommand(file, targetTrack, "<tmp-target.f32>")),
      ffmpegArgv([
        "ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", file,
        "-map", `0:a:${targetTrack}`, "-af", "<chain>",
        "-ac", "1", "-ar", String(ALIGN_RENDER_RATE), "-f", "f32le", "<tmp-chained.f32>",
      ]),
    ]
    const data: AlignData = { dryRun: true, file, refTrack, targetTrack, argvs }
    return outcome(Exit.ok, data, renderAlign)
  }
  const info = await stat(file).catch(() => null)
  if (info === null) throw new PreconditionError(`not found: ${file}`)
  if (!info.isFile()) throw new PreconditionError(`not a file: ${file}`)
  const dir = await mkdtemp(join(tmpdir(), "dev-align-"))
  try {
    const { alignment } = await alignTracks(ctx, file, refTrack, targetTrack, dir)
    const data: AlignData = { file, refTrack, targetTrack, ...alignment }
    return outcome(Exit.ok, data, renderAlign)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
