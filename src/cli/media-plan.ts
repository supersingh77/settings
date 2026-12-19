import { mkdtemp, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { loudnessCommand, parseLoudness } from "../core/audio"
import { Exit, PreconditionError } from "../core/errors"
import { alignEnvelopes } from "../core/media-align"
import { classifyTrack, planMix, type MeasuredTrack } from "../core/media-plan"
import { ffmpegArgv, ffprobeArgv, isWindows } from "../runtime/media"
import type { PlanData } from "./contract"
import { outcome, type Ctx, type Outcome } from "./ctx"
import { readEnvelope } from "./media-align"
import { probeFile } from "./media-probe"
import { renderPlan } from "./report"

export async function measurePlan(ctx: Ctx, file: string, targetLufs: number): Promise<Outcome> {
  if (ctx.args.dryRun) {
    const argvs = [
      ffprobeArgv(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name:stream_tags=title", "-of", "json", file]),
      ffmpegArgv(loudnessCommand(file, isWindows(), 0)),
    ]
    const data: PlanData = { dryRun: true, file, targetLufs, argvs }
    return outcome(Exit.ok, data, renderPlan)
  }
  const info = await stat(file).catch(() => null)
  if (info === null) throw new PreconditionError(`not found: ${file}`)
  if (!info.isFile()) throw new PreconditionError(`not a file: ${file}`)
  const probe = await probeFile(ctx, file)
  const audioStreams = (probe.streams ?? []).filter((s) => s.codec_type === "audio")
  if (audioStreams.length === 0) throw new PreconditionError(`no audio streams in ${file}`)
  const windows = isWindows()
  const measured: MeasuredTrack[] = []
  for (const [index, stream] of audioStreams.entries()) {
    const res = await ctx.env.run({ argv: ffmpegArgv(loudnessCommand(file, windows, index)) })
    if (res.code !== 0) {
      const detail = res.err.trim() || `ffmpeg exited ${res.code}`
      throw new PreconditionError(`cannot measure track ${index}: ${detail}`)
    }
    const loud = parseLoudness(res.out + res.err)
    measured.push({
      stream: index,
      title: stream.tags?.title,
      lufs: loud.lufs,
      lra: loud.lra,
      truePeak: loud.peak,
    })
  }
  const micStreams = measured.filter((t) => classifyTrack(t, measured.length) === "mic").map((t) => t.stream)
  const alignments = new Map<number, { offsetMs: number | null; driftPpm: number | null }>()
  if (micStreams.length >= 2) {
    const dir = await mkdtemp(join(tmpdir(), "dev-plan-"))
    try {
      const primary = micStreams[0]!
      const refEnv = await readEnvelope(ctx, file, primary, dir, "ref.f32")
      for (const secondary of micStreams.slice(1)) {
        const targetEnv = await readEnvelope(ctx, file, secondary, dir, `t${secondary}.f32`)
        const aligned = alignEnvelopes(refEnv, targetEnv)
        if (!aligned.silent) alignments.set(secondary, { offsetMs: aligned.offsetMs, driftPpm: aligned.driftPpm })
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  const plan = planMix(file, measured, targetLufs, alignments)
  const data: PlanData = { file, ...plan }
  return outcome(Exit.ok, data, renderPlan)
}
