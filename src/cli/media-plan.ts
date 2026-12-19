import { mkdtemp, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { loudnessCommand, parseLoudness } from "../core/audio"
import { Exit, PreconditionError } from "../core/errors"
import { speechGap } from "../core/media-balance"
import { mixTrial, type MixTrack } from "../core/media"
import { classifyTrack, planCommand, planMix, shiftGains, type MeasuredTrack, type PlannedTrack } from "../core/media-plan"
import { ffmpegArgv, ffprobeArgv, isWindows } from "../runtime/media"
import type { PlanData } from "./contract"
import { outcome, type Ctx, type Outcome } from "./ctx"
import { alignTracks } from "./media-align"
import { probeFile } from "./media-probe"
import { renderPlan } from "./report"

const TRIAL_ATTEMPTS = 3
const TARGET_TOLERANCE_LUFS = 0.2

export function mixTracksOf(tracks: readonly PlannedTrack[]): MixTrack[] {
  return tracks
    .filter((track) => track.role !== "silent" && track.gainDb !== null)
    .map((track) => ({
      stream: track.stream,
      gainDb: track.gainDb ?? 0,
      offsetMs: track.offsetMs ?? undefined,
      ratePpm: track.driftPpm ?? undefined,
    }))
}

async function correctToTarget(
  ctx: Ctx,
  file: string,
  tracks: readonly PlannedTrack[],
  targetLufs: number,
  dir: string,
): Promise<{ tracks: PlannedTrack[]; predictedLufs: number | null }> {
  if (mixTracksOf(tracks).length < 2) return { tracks: [...tracks], predictedLufs: null }
  const trialPath = join(dir, "trial.m4a")
  let current = [...tracks]
  let predicted: number | null = null
  for (let attempt = 0; attempt < TRIAL_ATTEMPTS; attempt++) {
    const trial = mixTrial(file, mixTracksOf(current), trialPath)
    const rendered = await ctx.env.run({ argv: ffmpegArgv(trial.argv) })
    if (rendered.code !== 0) {
      const detail = rendered.err.trim() || `ffmpeg exited ${rendered.code}`
      throw new PreconditionError(`cannot render the trial mix: ${detail}`)
    }
    const loud = await ctx.env.run({ argv: ffmpegArgv(loudnessCommand(trialPath, isWindows())) })
    if (loud.code !== 0) {
      const detail = loud.err.trim() || `ffmpeg exited ${loud.code}`
      throw new PreconditionError(`cannot measure the trial mix: ${detail}`)
    }
    const measured = parseLoudness(loud.out + loud.err).lufs
    if (measured === null) throw new PreconditionError("cannot measure the trial mix")
    const delta = Number((targetLufs - measured).toFixed(2))
    if (Math.abs(delta) <= TARGET_TOLERANCE_LUFS) {
      predicted = measured
      break
    }
    predicted = Number((measured + delta).toFixed(1))
    current = shiftGains(current, delta)
  }
  return { tracks: current, predictedLufs: predicted }
}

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
    const corrected = await correctToTarget(ctx, file, plan.tracks, targetLufs, dir)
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
