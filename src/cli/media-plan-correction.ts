import { loudnessCommand, parseLoudness } from "../core/audio"
import { PreconditionError } from "../core/errors"
import { mixTrial, type MixTrack } from "../core/media"
import { shiftGains, type PlannedTrack } from "../core/media-plan"
import { ffmpegArgv, isWindows } from "../runtime/media"
import type { Ctx } from "./ctx"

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

export async function correctToTarget(
  ctx: Ctx,
  file: string,
  tracks: readonly PlannedTrack[],
  targetLufs: number,
  trialPath: string,
): Promise<{ tracks: PlannedTrack[]; predictedLufs: number | null }> {
  if (mixTracksOf(tracks).length < 2) return { tracks: [...tracks], predictedLufs: null }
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
