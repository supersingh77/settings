import { readdir, stat } from "node:fs/promises"
import { join as joinPath } from "node:path"
import { Exit, PreconditionError } from "../core/errors"
import type { RunResult } from "../core/facet"
import * as audio from "../core/audio"
import { ffmpegArgv, isWindows } from "../runtime/media"
import type { LevelsData } from "./contract"
import { outcome, type Ctx, type Outcome } from "./ctx"
import { renderLevels } from "./report"

const NOISE_SECONDS = 5
const VOICE_START = 5
const VOICE_SECONDS = 12

async function filesUnder(target: string): Promise<string[]> {
  const info = await stat(target).catch(() => null)
  if (info === null) throw new PreconditionError(`not found: ${target}`)
  if (info.isDirectory()) return audio.audioFiles(await readdir(target)).map((name) => joinPath(target, name))
  return [target]
}

function levelCommands(file: string, track?: number): string[][] {
  const windows = isWindows()
  return [
    audio.volumedetectCommand(file, windows, { seconds: NOISE_SECONDS, stream: track }),
    audio.volumedetectCommand(file, windows, { start: VOICE_START, seconds: VOICE_SECONDS, stream: track }),
    audio.volumedetectCommand(file, windows, { start: VOICE_START, seconds: VOICE_SECONDS, filter: "lowpass=f=300", stream: track }),
    audio.volumedetectCommand(file, windows, { start: VOICE_START, seconds: VOICE_SECONDS, filter: "highpass=f=300,lowpass=f=3000", stream: track }),
    audio.volumedetectCommand(file, windows, { start: VOICE_START, seconds: VOICE_SECONDS, filter: "highpass=f=3000", stream: track }),
    audio.loudnessCommand(file, windows, track),
  ]
}

export async function measureLevels(ctx: Ctx, target: string, track?: number): Promise<Outcome> {
  const files = await filesUnder(target)
  if (files.length === 0) throw new PreconditionError(`no audio files in ${target}`)
  if (ctx.args.dryRun) {
    const dry: LevelsData = { dryRun: true, files, argvs: files.flatMap((file) => levelCommands(file, track).map(ffmpegArgv)) }
    return outcome(Exit.ok, dry, renderLevels)
  }
  const exec = async (argv: string[]): Promise<RunResult> => ctx.env.run({ argv: ffmpegArgv(argv) })
  const rows: audio.LevelRow[] = []
  for (const file of files) {
    const [noise, voice, body, mid, high, loudness] = levelCommands(file, track)
    const measure = async (argv: string[] | undefined): Promise<RunResult> =>
      argv ? exec(argv) : { code: 0, out: "", err: "" }
    const noiseRun = await measure(noise)
    const voiceRun = await measure(voice)
    const bodyRun = await measure(body)
    const midRun = await measure(mid)
    const highRun = await measure(high)
    const loudRun = await measure(loudness)
    const text = (run: RunResult): string => run.out + run.err
    const noiseLevel = audio.parseVolumedetect(text(noiseRun))
    const voiceLevel = audio.parseVolumedetect(text(voiceRun))
    const bodyLevel = audio.parseVolumedetect(text(bodyRun))
    const midLevel = audio.parseVolumedetect(text(midRun))
    const highLevel = audio.parseVolumedetect(text(highRun))
    const loud = audio.parseLoudness(text(loudRun))
    const problem = audio.failureNote([noiseRun, voiceRun, bodyRun, midRun, highRun, loudRun])
    const snrDb = noiseLevel.mean !== null && voiceLevel.mean !== null
      ? Math.round((voiceLevel.mean - noiseLevel.mean) * 10) / 10
      : null
    const row: audio.LevelRow = {
      file,
      snrDb,
      noiseDb: noiseLevel.mean,
      voiceDb: voiceLevel.mean,
      peakDb: voiceLevel.peak,
      lufs: loud.lufs,
      lra: loud.lra,
      truePeak: loud.peak,
      bodyDb: bodyLevel.mean,
      midDb: midLevel.mean,
      highDb: highLevel.mean,
      problem,
    }
    rows.push(row)
  }
  const data: LevelsData = { files, rows }
  return outcome(Exit.ok, data, renderLevels)
}
