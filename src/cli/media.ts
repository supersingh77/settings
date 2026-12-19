import { UsageError, WrongForm } from "../core/errors"
import * as mediaModule from "../core/media"
import { gainAudio } from "../core/media-audio"
import type { Ctx, Outcome, Verb } from "./ctx"
import { measureAlign } from "./media-align"
import { audioIndex, duration, gainDb, lufs, timestamp } from "./media-args"
import { measureLevels } from "./media-levels"
import { measurePlan } from "./media-plan"
import { command, join, mic, normalize } from "./media-run"

const FLAGS = ["offset", "drift", "track", "duration", "target", "seconds"] as const

type Action = {
  min: number
  flags: readonly (typeof FLAGS)[number][]
  readOnly?: true
  run: (ctx: Ctx, rest: readonly string[]) => Promise<Outcome>
}

const at = (rest: readonly string[], index: number): string => rest[index] ?? ""

const ACTIONS = new Map<string, Action>([
  ["extract", { min: 1, flags: ["track"], run: (ctx, r) => command(ctx, mediaModule.extractAudio(at(r, 0), r[1], audioIndex(ctx, "extract")), [at(r, 0)]) }],
  ["remux", { min: 2, flags: [], run: (ctx, r) => command(ctx, mediaModule.remuxAudio(at(r, 0), at(r, 1), r[2]), [at(r, 0), at(r, 1)]) }],
  ["denoise", { min: 1, flags: [], run: (ctx, r) => command(ctx, mediaModule.denoiseAudio(at(r, 0), r[1]), [at(r, 0)]) }],
  ["join", { min: 2, flags: [], run: (ctx, r) => join(ctx, at(r, 0), at(r, 1), r[2]) }],
  ["trim", { min: 2, flags: ["duration"], run: (ctx, r) => command(ctx, mediaModule.trimVideo(at(r, 0), timestamp(at(r, 1), "media trim start"), duration(ctx), r[2]), [at(r, 0)]) }],
  ["mix", { min: 1, flags: ["track", "offset", "drift"], run: (ctx, r) => {
    const tracks = mediaModule.parseMixTracks(ctx.args.values.track ?? [], ctx.args.values.offset ?? [], ctx.args.values.drift ?? [])
    return command(ctx, mediaModule.mixAudio(at(r, 0), tracks, r[1]), [at(r, 0)])
  } }],
  ["gain", { min: 2, flags: ["track"], run: (ctx, r) => command(ctx, gainAudio(at(r, 0), gainDb(at(r, 1)), r[2], audioIndex(ctx, "gain")), [at(r, 0)]) }],
  ["normalize", { min: 1, flags: ["track", "target"], run: (ctx, r) => normalize(ctx, at(r, 0), r[1], audioIndex(ctx, "normalize")) }],
  ["mic", { min: 0, flags: ["seconds"], readOnly: true, run: (ctx) => mic(ctx) }],
  ["levels", { min: 1, flags: ["track"], readOnly: true, run: (ctx, r) => measureLevels(ctx, at(r, 0), audioIndex(ctx, "levels")) }],
  ["align", { min: 1, flags: ["track"], readOnly: true, run: (ctx, r) => measureAlign(ctx, at(r, 0)) }],
  ["plan", { min: 1, flags: ["target"], readOnly: true, run: (ctx, r) => measurePlan(ctx, at(r, 0), lufs(ctx)) }],
])

function refuseFlags(ctx: Ctx, name: string, allowed: readonly string[]): void {
  const used = FLAGS.find((flag) => !allowed.includes(flag) && ctx.args.values[flag] !== undefined)
  if (used !== undefined) throw new UsageError(`media ${name} does not take --${used}`)
}

const media: Verb = {
  name: "media",
  usage: "media extract <video> [output] [--track <index>] | remux <video> <audio> [output] | join <first> <second> [output] | denoise <video> [output] | trim <video> <start> [output] [--duration <time>] | mix <video> [output] --track <index>=<gain-db> (at least two) [--offset <index>=<ms>] [--drift <index>=<ppm>] | gain <file> <dB> [output] [--track <index>] | normalize <file> [output] [--target <LUFS>] [--track <index>] | mic [--seconds N] | levels <file|folder> [--track <index>] | align <file> --track <ref> --track <target> | plan <file> [--target <LUFS>]",
  mutates: "host",
  readOnly: (args) => ACTIONS.get(args.positional[0] ?? "")?.readOnly === true,
  run: async (ctx): Promise<Outcome> => {
    const [name, ...rest] = ctx.args.positional
    if (name === undefined) throw new WrongForm()
    const action = ACTIONS.get(name)
    refuseFlags(ctx, name, action?.flags ?? [])
    if (action === undefined || rest.slice(0, action.min).some((word) => word === "") || rest.length < action.min) throw new WrongForm()
    return action.run(ctx, rest)
  },
}

export const mediaVerbs: Verb[] = [media]
