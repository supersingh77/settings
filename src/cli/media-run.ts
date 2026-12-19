import { unlink, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { Exit, PreconditionError } from "../core/errors"
import type { RunResult } from "../core/facet"
import * as audio from "../core/audio"
import { parseLoudnorm, type Loudnorm } from "../core/audio"
import * as mediaModule from "../core/media"
import { loudnormMeasure, normalizeAudio } from "../core/media-audio"
import { probeMismatch } from "../core/media-probe"
import { ffmpegArgv, isWindows } from "../runtime/media"
import type { MediaCommandData, MicData, MicReading } from "./contract"
import { outcome, type Ctx, type Outcome } from "./ctx"
import { lufs, positive } from "./media-args"
import { fileProblem } from "./media-io"
import { probeFile, probeOffsetMs } from "./media-probe"
import { renderMediaCommand, renderMic } from "./report"

export const done = (code: number, data: MediaCommandData): Outcome => outcome(code, data, renderMediaCommand)

const failed = (result: RunResult, argv: string[]): Outcome => done(Exit.failed, { code: result.code, err: result.err.trim(), argv })

async function inputProblem(paths: readonly string[]): Promise<string | undefined> {
  for (const path of paths) {
    const problem = await fileProblem(path)
    if (problem !== undefined) return problem
  }
  return undefined
}

export async function command(ctx: Ctx, file: mediaModule.MediaCommand, inputs: readonly string[] = []): Promise<Outcome> {
  const argv = ffmpegArgv(file.argv)
  if (ctx.args.dryRun) return done(Exit.ok, { dryRun: true, output: file.output, argv })
  const problem = await inputProblem(inputs)
  if (problem !== undefined) throw new PreconditionError(problem)
  const result = await ctx.env.run({ argv })
  if (result.code !== 0) return failed(result, argv)
  return done(Exit.ok, { output: file.output })
}

export async function join(ctx: Ctx, first: string, second: string, output?: string): Promise<Outcome> {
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

export async function mic(ctx: Ctx): Promise<Outcome> {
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

export async function normalize(ctx: Ctx, file: string, output?: string, stream?: number): Promise<Outcome> {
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
  if (measured.code !== 0) return failed(measured, measure)
  const loudness = parseLoudnorm(measured.out + measured.err)
  if (loudness === null) return done(Exit.failed, { err: "cannot read the loudnorm measurement", argv: measure })
  if (loudness.input_i === "-inf") return done(Exit.failed, { err: "normalize found no measurable audio", argv: measure })
  const command = normalizeAudio(file, target, loudness, output, stream)
  const result = await ctx.env.run({ argv: ffmpegArgv(command.argv) })
  if (result.code !== 0) return failed(result, ffmpegArgv(command.argv))
  return done(Exit.ok, { output: command.output })
}
