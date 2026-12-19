import { stat, unlink, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { Exit, PreconditionError, UsageError, WrongForm } from "../core/errors"
import type { RunResult } from "../core/facet"
import * as audio from "../core/audio"
import { parseLoudnorm, type Loudnorm } from "../core/audio"
import * as mediaModule from "../core/media"
import { gainAudio, loudnormMeasure, normalizeAudio } from "../core/media-audio"
import { probeMismatch } from "../core/media-probe"
import { ffmpegArgv, isWindows } from "../runtime/media"
import type { MediaCommandData, MicData, MicReading } from "./contract"
import { outcome, type Ctx, type Outcome, type Verb } from "./ctx"
import { measureAlign } from "./media-align"
import { measureLevels } from "./media-levels"
import { measurePlan } from "./media-plan"
import { probeFile, probeOffsetMs } from "./media-probe"
import { renderMediaCommand, renderMic } from "./report"

const TRACK_ACTIONS = new Set(["mix", "levels", "extract", "gain", "normalize", "align"])
const TIME = /^(?:\d+(?:\.\d+)?|\d{1,2}:\d{1,2}(?::\d{1,2}(?:\.\d+)?)?)$/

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
  const mismatch = probeMismatch(await probeFile(ctx, first), await probeFile(ctx, second))
  if (mismatch !== undefined) throw new PreconditionError(`media join: ${mismatch}`)
  const entries = [resolve(first), resolve(second)].map((path) => path.replaceAll("\\", "/"))
  try {
    await writeFile(file.list, mediaModule.concatText(entries))
  } catch (error) {
    throw new PreconditionError(`cannot write ${file.list}: ${error instanceof Error ? error.message : String(error)}`)
  }
  try {
    const out = await command(ctx, file)
    if (out.code !== Exit.ok) return out
    const offsetMs = await probeOffsetMs(ctx, file.output)
    return offsetMs === undefined ? out : done(Exit.ok, { output: file.output, offsetMs })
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
  const listing = await ctx.env.run({ argv: ffmpegArgv(audio.listDevicesCommand()) })
  const devices = audio.parseDeviceList(listing.out + listing.err)
  if (devices.length === 0) throw new PreconditionError("no DirectShow audio capture devices found")
  const commands = devices.map((device) => audio.micCommand(device, seconds, true))
  if (ctx.args.dryRun) {
    const dry: MicData = { dryRun: true, devices, seconds, argvs: commands.map(ffmpegArgv) }
    return outcome(Exit.ok, dry, renderMic)
  }
  const readings: MicReading[] = []
  for (const [index, device] of devices.entries()) {
    const result = await ctx.env.run({ argv: ffmpegArgv(commands[index] ?? []) })
    const level = audio.parseVolumedetect(result.out + result.err)
    readings.push({ device, code: result.code, mean: level.mean, peak: level.peak })
  }
  const data: MicData = { devices, seconds, readings }
  return outcome(Exit.ok, data, renderMic)
}

function timestamp(value: string, label: string): string {
  if (!TIME.test(value)) throw new UsageError(`${label} needs seconds or HH:MM:SS`)
  return value
}

function duration(ctx: Ctx): string | undefined {
  const raw = ctx.args.values.duration?.[0]
  return raw === undefined ? undefined : timestamp(raw, "--duration")
}

function audioIndex(ctx: Ctx, action: string): number | undefined {
  const values = ctx.args.values.track
  if (values === undefined) return undefined
  if (values.length > 1) throw new UsageError(`media ${action} takes one --track`)
  const value = values[0] ?? ""
  if (!/^\d+$/.test(value)) throw new UsageError(`--track needs an audio index, not ${value}`)
  return Number(value)
}

function gainDb(value: string): number {
  const number = Number(value)
  if (value.trim() === "" || !Number.isFinite(number) || number < -60 || number > 24) {
    throw new UsageError("media gain needs dB from -60 to 24")
  }
  return number
}

function lufs(ctx: Ctx): number {
  const raw = ctx.args.values.target?.[0]
  if (raw === undefined) return -18
  const value = Number(raw)
  if (raw.trim() === "" || !Number.isFinite(value) || value < -40 || value > -5) {
    throw new UsageError("--target needs LUFS from -40 to -5")
  }
  return value
}

async function normalize(ctx: Ctx, file: string, output?: string, stream?: number): Promise<Outcome> {
  const target = lufs(ctx)
  const measure = ffmpegArgv(loudnormMeasure(file, target, isWindows() ? "NUL" : "-", stream))
  if (ctx.args.dryRun) {
    const placeholder: Loudnorm = { input_i: "<measured>", input_tp: "<measured>", input_lra: "<measured>", input_thresh: "<measured>", offset: "<measured>" }
    const preview = normalizeAudio(file, target, placeholder, output, stream)
    return done(Exit.ok, { dryRun: true, output: preview.output, argv: measure, argvSecond: ffmpegArgv(preview.argv) })
  }
  const problem = await inputProblem([file])
  if (problem !== undefined) throw new PreconditionError(problem)
  const measured = await ctx.env.run({ argv: measure })
  if (measured.code !== 0) return done(Exit.failed, { code: measured.code, err: measured.err.trim(), argv: measure })
  const loudness = parseLoudnorm(measured.out + measured.err)
  if (loudness === null) return done(Exit.failed, { err: "cannot read the loudnorm measurement", argv: measure })
  if (loudness.input_i === "-inf") return done(Exit.failed, { err: "normalize found no measurable audio", argv: measure })
  const command = normalizeAudio(file, target, loudness, output, stream)
  const result = await ctx.env.run({ argv: ffmpegArgv(command.argv) })
  if (result.code !== 0) return done(Exit.failed, { code: result.code, err: result.err.trim(), argv: ffmpegArgv(command.argv) })
  return done(Exit.ok, { output: command.output })
}

const media: Verb = {
  name: "media",
  usage: "media extract <video> [output] [--track <index>] | remux <video> <audio> [output] | join <first> <second> [output] | denoise <video> [output] | trim <video> <start> [output] [--duration <time>] | mix <video> [output] --track <index>=<gain-db> (at least two) [--offset <index>=<ms>] [--drift <index>=<ppm>] | gain <file> <dB> [output] [--track <index>] | normalize <file> [output] [--target <LUFS>] [--track <index>] | mic [--seconds N] | levels <file|folder> [--track <index>] | align <file> --track <ref> --track <target> | plan <file> [--target <LUFS>]",
  mutates: "host",
  readOnly: (args) => ["levels", "mic", "align", "plan"].includes(args.positional[0] ?? ""),
  run: async (ctx): Promise<Outcome> => {
    const [action, ...rest] = ctx.args.positional
    if (action !== undefined && action !== "mix") refuseFlags(ctx, action, ["offset", "drift"])
    if (action !== undefined && !TRACK_ACTIONS.has(action)) refuseFlags(ctx, action, ["track"])
    if (action !== undefined && action !== "trim") refuseFlags(ctx, action, ["duration"])
    if (action !== undefined && action !== "normalize" && action !== "plan") refuseFlags(ctx, action, ["target"])
    if (action !== undefined && action !== "mic") refuseFlags(ctx, action, ["seconds"])
    if (action === "extract" && rest[0]) return command(ctx, mediaModule.extractAudio(rest[0], rest[1], audioIndex(ctx, "extract")), [rest[0]])
    if (action === "remux" && rest[0] && rest[1]) return command(ctx, mediaModule.remuxAudio(rest[0], rest[1], rest[2]), [rest[0], rest[1]])
    if (action === "denoise" && rest[0]) return command(ctx, mediaModule.denoiseAudio(rest[0], rest[1]), [rest[0]])
    if (action === "join" && rest[0] && rest[1]) return join(ctx, rest[0], rest[1], rest[2])
    if (action === "trim" && rest[0] && rest[1]) {
      const length = duration(ctx)
      return command(ctx, mediaModule.trimVideo(rest[0], timestamp(rest[1], "media trim start"), length, rest[2]), [rest[0]])
    }
    if (action === "mix" && rest[0]) {
      const tracks = mediaModule.parseMixTracks(
        ctx.args.values.track ?? [],
        ctx.args.values.offset ?? [],
        ctx.args.values.drift ?? [],
      )
      return command(ctx, mediaModule.mixAudio(rest[0], tracks, rest[1]), [rest[0]])
    }
    if (action === "gain" && rest[0] && rest[1]) {
      return command(ctx, gainAudio(rest[0], gainDb(rest[1]), rest[2], audioIndex(ctx, "gain")), [rest[0]])
    }
    if (action === "normalize" && rest[0]) return normalize(ctx, rest[0], rest[1], audioIndex(ctx, "normalize"))
    if (action === "mic") return mic(ctx)
    if (action === "levels" && rest[0]) return measureLevels(ctx, rest[0], audioIndex(ctx, "levels"))
    if (action === "align" && rest[0]) return measureAlign(ctx, rest[0])
    if (action === "plan" && rest[0]) return measurePlan(ctx, rest[0], lufs(ctx))
    throw new WrongForm()
  },
}

export const mediaVerbs: Verb[] = [media]
