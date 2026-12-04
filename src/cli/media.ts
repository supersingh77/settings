import { readdir, stat, unlink, writeFile } from "node:fs/promises"
import { join as joinPath, resolve } from "node:path"
import { Exit, PreconditionError, UsageError, WrongForm } from "../core/errors"
import type { RunResult } from "../core/facet"
import * as audio from "../core/audio"
import * as mediaModule from "../core/media"
import { ffmpegArgv, isWindows } from "../runtime/media"
import type { LevelsData, MediaCommandData, MicData, MicReading } from "./contract"
import { outcome, type Ctx, type Outcome, type Verb } from "./ctx"
import { renderLevels, renderMediaCommand, renderMic } from "./report"

const NOISE_SECONDS = 5
const VOICE_START = 5
const VOICE_SECONDS = 12
const MIX_FLAGS = ["track", "offset", "drift"] as const
const MIC_FLAGS = ["seconds"] as const

async function exec(ctx: Ctx, argv: readonly string[]): Promise<RunResult> {
  return ctx.env.run({ argv: ffmpegArgv(argv) })
}

const done = (code: number, data: MediaCommandData): Outcome => outcome(code, data, renderMediaCommand)

async function inputProblem(paths: readonly string[]): Promise<string | undefined> {
  for (const path of paths) {
    const info = await stat(path).catch(() => null)
    if (info === null) return `not found: ${path}`
    if (!info.isFile()) return `not a file: ${path}`
  }
  return undefined
}

function refuseFlags(ctx: Ctx, action: string, flags: readonly string[]): void {
  const used = flags.find((name) => ctx.args.values[name] !== undefined)
  if (used !== undefined) throw new UsageError(`media ${action} does not take --${used}`)
}

async function command(ctx: Ctx, file: mediaModule.MediaCommand, inputs: readonly string[] = []): Promise<Outcome> {
  const argv = ffmpegArgv(file.argv)
  if (ctx.args.dryRun) return done(Exit.ok, { dryRun: true, output: file.output, argv })
  const problem = await inputProblem(inputs)
  if (problem !== undefined) throw new PreconditionError(problem)
  const result = await ctx.env.run({ argv })
  if (result.code !== 0) return done(Exit.failed, { code: result.code, err: result.err.trim(), argv })
  return done(Exit.ok, { output: file.output })
}

async function join(ctx: Ctx, first: string, second: string, output?: string): Promise<Outcome> {
  const file = mediaModule.joinPair(first, second, output)
  if (ctx.args.dryRun) {
    return done(Exit.ok, { dryRun: true, output: file.output, list: file.list, argv: ffmpegArgv(file.argv) })
  }
  const problem = await inputProblem([first, second])
  if (problem !== undefined) throw new PreconditionError(problem)
  const entries = [resolve(first), resolve(second)].map((path) => path.replaceAll("\\", "/"))
  try {
    await writeFile(file.list, mediaModule.concatText(entries))
  } catch (error) {
    throw new PreconditionError(`cannot write ${file.list}: ${error instanceof Error ? error.message : String(error)}`)
  }
  try {
    return await command(ctx, file)
  } finally {
    await unlink(file.list).catch(() => {})
  }
}

function positive(ctx: Ctx, key: string, fallback: number): number {
  const raw = ctx.args.values[key]?.[0]
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0) throw new UsageError(`--${key} needs a positive number`)
  return value
}

async function mic(ctx: Ctx): Promise<Outcome> {
  if (!isWindows()) throw new PreconditionError("media mic uses DirectShow, so it is Windows-only")
  const seconds = positive(ctx, "seconds", 5)
  const listing = await exec(ctx, audio.listDevicesCommand())
  const devices = audio.parseDeviceList(listing.out + listing.err)
  if (devices.length === 0) throw new PreconditionError("no DirectShow audio capture devices found")
  const commands = devices.map((device) => audio.micCommand(device, seconds, true))
  if (ctx.args.dryRun) {
    const dry: MicData = { dryRun: true, devices, seconds, argvs: commands.map(ffmpegArgv) }
    return outcome(Exit.ok, dry, renderMic)
  }
  const readings: MicReading[] = []
  for (const [index, device] of devices.entries()) {
    const result = await exec(ctx, commands[index] ?? [])
    const level = audio.parseVolumedetect(result.out + result.err)
    readings.push({ device, code: result.code, mean: level.mean, peak: level.peak })
  }
  const data: MicData = { devices, seconds, readings }
  return outcome(Exit.ok, data, renderMic)
}

async function filesUnder(target: string): Promise<string[]> {
  const info = await stat(target).catch(() => null)
  if (info === null) throw new PreconditionError(`not found: ${target}`)
  if (info.isDirectory()) return audio.audioFiles(await readdir(target)).map((name) => joinPath(target, name))
  return [target]
}

function levelCommands(file: string): string[][] {
  const windows = isWindows()
  return [
    audio.volumedetectCommand(file, windows, { seconds: NOISE_SECONDS }),
    audio.volumedetectCommand(file, windows, { start: VOICE_START, seconds: VOICE_SECONDS }),
    audio.volumedetectCommand(file, windows, { start: VOICE_START, seconds: VOICE_SECONDS, filter: "lowpass=f=300" }),
    audio.volumedetectCommand(file, windows, { start: VOICE_START, seconds: VOICE_SECONDS, filter: "highpass=f=300,lowpass=f=3000" }),
    audio.volumedetectCommand(file, windows, { start: VOICE_START, seconds: VOICE_SECONDS, filter: "highpass=f=3000" }),
    audio.loudnessCommand(file, windows),
  ]
}

async function levels(ctx: Ctx, target: string): Promise<Outcome> {
  const files = await filesUnder(target)
  if (files.length === 0) throw new PreconditionError(`no audio files in ${target}`)
  if (ctx.args.dryRun) {
    const dry: LevelsData = { dryRun: true, files, argvs: files.flatMap((file) => levelCommands(file).map(ffmpegArgv)) }
    return outcome(Exit.ok, dry, renderLevels)
  }
  const rows: audio.LevelRow[] = []
  for (const file of files) {
    const [noise, voice, body, mid, high, loudness] = levelCommands(file)
    const measure = async (argv: string[] | undefined): Promise<RunResult> =>
      argv ? exec(ctx, argv) : { code: 0, out: "", err: "" }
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

const media: Verb = {
  name: "media",
  usage: "media extract <video> [output] | remux <video> <audio> [output] | join <first> <second> [output] | denoise <video> [output] | mix <video> [output] --track <index>=<gain-db> (at least two) [--offset <index>=<ms>] [--drift <index>=<ppm>] | mic [--seconds N] | levels <file|folder>",
  mutates: "host",
  readOnly: (args) => args.positional[0] === "levels" || args.positional[0] === "mic",
  run: async (ctx): Promise<Outcome> => {
    const [action, ...rest] = ctx.args.positional
    if (action !== undefined && action !== "mix") refuseFlags(ctx, action, MIX_FLAGS)
    if (action !== undefined && action !== "mic") refuseFlags(ctx, action, MIC_FLAGS)
    if (action === "extract" && rest[0]) return command(ctx, mediaModule.extractAudio(rest[0], rest[1]), [rest[0]])
    if (action === "remux" && rest[0] && rest[1]) return command(ctx, mediaModule.remuxAudio(rest[0], rest[1], rest[2]), [rest[0], rest[1]])
    if (action === "denoise" && rest[0]) return command(ctx, mediaModule.denoiseAudio(rest[0], rest[1]), [rest[0]])
    if (action === "join" && rest[0] && rest[1]) return join(ctx, rest[0], rest[1], rest[2])
    if (action === "mix" && rest[0]) {
      const tracks = mediaModule.parseMixTracks(
        ctx.args.values.track ?? [],
        ctx.args.values.offset ?? [],
        ctx.args.values.drift ?? [],
      )
      return command(ctx, mediaModule.mixAudio(rest[0], tracks, rest[1]), [rest[0]])
    }
    if (action === "mic") return mic(ctx)
    if (action === "levels" && rest[0]) return levels(ctx, rest[0])
    throw new WrongForm()
  },
}

export const mediaVerbs: Verb[] = [media]
