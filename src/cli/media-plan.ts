import { mkdtemp, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { loudnessCommand, parseLoudness } from "../core/audio"
import { Exit, PreconditionError } from "../core/errors"
import { speechGap } from "../core/media-balance"
import { classifyTrack, planCommand, planMix, type MeasuredTrack } from "../core/media-plan"
import { ffmpegArgv, ffprobeArgv, isWindows } from "../runtime/media"
import type { PlanData } from "./contract"
import { outcome, type Ctx, type Outcome } from "./ctx"
import { alignTracks } from "./media-align"
import { correctToTarget } from "./media-plan-correction"
import { probeFile } from "./media-probe"
import { renderPlan } from "./report"

export async function measurePlan(ctx: Ctx, file: string, targetLufs: number): Promise<Outcome> {
  if (ctx.args.dryRun) {
    const argvs = [
      ffprobeArgv(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name:stream_tags=title", "-of", "json", file]),
      ffmpegArgv(loudnessCommand(file, isWindows(), 0)),
      ffmpegArgv([
        "ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", file,
        "-filter_complex", "<mix chain>", "-map", "[mix]",
        "-c:a", "aac", "-b:a", "192k", "<tmp-trial.m4a>",
      ]),
      ffmpegArgv(loudnessCommand("<tmp-trial.m4a>", isWindows())),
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
  const micStreams = measured
    .filter((track) => classifyTrack(track, measured.length) === "mic")
    .map((track) => track.stream)
  const alignments = new Map<number, { offsetMs: number | null; driftPpm: number | null }>()
  const gaps = new Map<number, number>()
  const dir = await mkdtemp(join(tmpdir(), "dev-plan-"))
  try {
    if (micStreams.length >= 2) {
      const primary = micStreams[0]!
      let ref: Float32Array | undefined
      for (const secondary of micStreams.slice(1)) {
        const aligned = await alignTracks(ctx, file, primary, secondary, dir)
        ref ??= aligned.ref
        if (aligned.alignment.offsetMs !== null) {
          alignments.set(secondary, {
            offsetMs: aligned.alignment.offsetMs,
            driftPpm: aligned.alignment.driftPpm,
          })
        }
        const gap = speechGap(ref, aligned.target)
        if (gap.frames > 0) gaps.set(secondary, gap.gapDb)
      }
    }
    const plan = planMix(file, measured, targetLufs, alignments, gaps)
    const corrected = await correctToTarget(ctx, file, plan.tracks, targetLufs, join(dir, "trial.m4a"))
    const data: PlanData = {
      file,
      targetLufs,
      tracks: corrected.tracks,
      command: planCommand(file, corrected.tracks),
      predictedLufs: corrected.predictedLufs,
    }
    return outcome(Exit.ok, data, renderPlan)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
