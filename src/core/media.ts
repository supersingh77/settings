import { UsageError } from "./errors"

export type MediaCommand = { output: string; argv: string[] }
export type MixTrack = { stream: number; gainDb: number; offsetMs?: number; ratePpm?: number }

export const AUDIO_BITRATE = "192k"

export const VIDEO_CONTAINERS = [".mp4", ".mkv", ".mov"]
const AUDIO_CONTAINERS = [".flac", ".wav", ".m4a", ".mp3", ".opus"]

function toSeconds(time: string): number {
  const parts = time.split(":").map(Number)
  if (parts.length === 1) return parts[0] ?? 0
  if (parts.length === 2) return (parts[0] ?? 0) * 60 + (parts[1] ?? 0)
  return (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0)
}

export function directoryOf(path: string): string {
  const at = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"))
  return at < 0 ? "" : path.slice(0, at)
}

function baseName(path: string): string {
  const at = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"))
  return at < 0 ? path : path.slice(at + 1)
}

export function stem(path: string): string {
  const name = baseName(path)
  const dot = name.lastIndexOf(".")
  return dot <= 0 ? name : name.slice(0, dot)
}

export function extensionOf(path: string): string {
  const name = baseName(path)
  const dot = name.lastIndexOf(".")
  return dot <= 0 ? "" : name.slice(dot).toLowerCase()
}

export function joinPath(directory: string, name: string): string {
  if (directory === "") return name
  const separator = directory.includes("\\") && !directory.includes("/") ? "\\" : "/"
  return directory + separator + name
}

export function extractAudio(video: string, output?: string, stream?: number): MediaCommand {
  const target = output ?? joinPath(directoryOf(video), stem(video) + "_audio.m4a")
  const mapping = stream === undefined ? [] : ["-map", `0:a:${stream}`]
  return { output: target, argv: ["ffmpeg", "-y", "-i", video, ...mapping, "-vn", "-c:a", "copy", target] }
}

export function remuxAudio(video: string, audio: string, output?: string): MediaCommand {
  const target = output ?? joinPath(directoryOf(video), stem(video) + "_remuxed.mp4")
  const argv = [
    "ffmpeg", "-y", "-i", video, "-i", audio,
    "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "copy", "-c:a", "aac", "-b:a", AUDIO_BITRATE,
    "-movflags", "+faststart", target,
  ]
  return { output: target, argv }
}

export function denoiseAudio(video: string, output?: string): MediaCommand {
  const target = output ?? joinPath(directoryOf(video), stem(video) + "_denoised.mp4")
  const argv = [
    "ffmpeg", "-y", "-i", video,
    "-map", "0:v:0", "-map", "0:a:0",
    "-c:v", "copy", "-af", "afftdn", "-c:a", "aac", "-b:a", AUDIO_BITRATE,
    "-movflags", "+faststart", target,
  ]
  return { output: target, argv }
}

export function trimVideo(video: string, start: string, duration?: string, output?: string): MediaCommand {
  const extension = extensionOf(video) || ".mp4"
  const target = output ?? joinPath(directoryOf(video), stem(video) + "_trimmed" + extension)
  if (AUDIO_CONTAINERS.includes(extension)) {
    const startSec = toSeconds(start)
    const endPart = duration === undefined ? "" : `:end=${startSec + toSeconds(duration)}`
    const filter = `atrim=start=${startSec}${endPart},asetpts=PTS-STARTPTS`
    const outExt = extensionOf(target)
    const codec = outExt === ".flac" ? ["-c:a", "flac", "-compression_level", "8"] : ["-c:a", "aac", "-b:a", AUDIO_BITRATE]
    return { output: target, argv: ["ffmpeg", "-y", "-i", video, "-map", "0:a:0", "-af", filter, ...codec, target] }
  }
  const length = duration === undefined ? [] : ["-t", duration]
  return {
    output: target,
    argv: ["ffmpeg", "-y", "-ss", start, "-i", video, ...length, "-map", "0", "-c", "copy", "-avoid_negative_ts", "make_zero", target],
  }
}

function indexedValue(value: string, flag: string, minimum: number, maximum: number): { stream: number; value: number } {
  const match = /^(\d+)=([+-]?(?:\d+(?:\.\d*)?|\.\d+))$/.exec(value)
  const stream = Number(match?.[1])
  const amount = Number(match?.[2])
  if (!match || !Number.isInteger(stream) || !Number.isFinite(amount) || amount < minimum || amount > maximum) {
    throw new UsageError(`invalid --${flag} ${value}; use audio-index=value from ${minimum} to ${maximum}`)
  }
  return { stream, value: amount }
}

export function parseMixTracks(values: readonly string[], offsets: readonly string[] = [], rates: readonly string[] = []): MixTrack[] {
  if (values.length < 2) throw new UsageError("media mix needs at least two --track values")
  const tracks: MixTrack[] = values.map((value) => {
    const parsed = indexedValue(value, "track", -60, 24)
    return { stream: parsed.stream, gainDb: parsed.value }
  })
  if (new Set(tracks.map((track) => track.stream)).size !== tracks.length) {
    throw new UsageError("media mix cannot repeat an audio index")
  }
  const byStream = new Map(tracks.map((track) => [track.stream, track]))
  const apply = (items: readonly string[], flag: string, minimum: number, maximum: number, key: "offsetMs" | "ratePpm") => {
    const seen = new Set<number>()
    for (const item of items) {
      const parsed = indexedValue(item, flag, minimum, maximum)
      const track = byStream.get(parsed.stream)
      if (!track) throw new UsageError(`--${flag} refers to unselected audio index ${parsed.stream}`)
      if (seen.has(parsed.stream)) throw new UsageError(`--${flag} cannot repeat an audio index`)
      track[key] = parsed.value
      seen.add(parsed.stream)
    }
  }
  apply(offsets, "offset", -500, 500, "offsetMs")
  apply(rates, "drift", -5000, 5000, "ratePpm")
  return tracks
}

export function mixFilter(tracks: readonly MixTrack[]): string {
  const filters = tracks.map((track, index) => {
    const chain: string[] = []
    if (track.ratePpm) chain.push(`atempo=${(1 + track.ratePpm / 1_000_000).toFixed(6)}`)
    if (track.offsetMs !== undefined && track.offsetMs < 0) chain.push(`atrim=start=${(Math.abs(track.offsetMs) / 1000).toFixed(6)}`)
    if (track.offsetMs !== undefined && track.offsetMs > 0) chain.push(`adelay=${track.offsetMs}|${track.offsetMs}`)
    if (track.offsetMs !== undefined || track.ratePpm !== undefined) chain.push("asetpts=PTS-STARTPTS")
    chain.push(`volume=${track.gainDb}dB`)
    return `[0:a:${track.stream}]${chain.join(",")}[t${index}]`
  })
  const inputs = tracks.map((_, index) => `[t${index}]`).join("")
  filters.push(`${inputs}amix=inputs=${tracks.length}:duration=first:normalize=0,alimiter=limit=0.70:level=0:attack=5:release=50[mix]`)
  return filters.join(";")
}

export function mixAudio(video: string, tracks: readonly MixTrack[], output?: string): MediaCommand {
  const target = output ?? joinPath(directoryOf(video), stem(video) + "_mixed.mp4")
  const argv = [
    "ffmpeg", "-y", "-i", video,
    "-filter_complex", mixFilter(tracks),
    "-map", "0:v:0", "-map", "[mix]",
    "-c:v", "copy", "-c:a", "aac", "-b:a", AUDIO_BITRATE,
    "-movflags", "+faststart", target,
  ]
  return { output: target, argv }
}

export function mixTrial(video: string, tracks: readonly MixTrack[], output: string): MediaCommand {
  const argv = [
    "ffmpeg", "-y", "-i", video,
    "-filter_complex", mixFilter(tracks),
    "-map", "[mix]",
    "-c:a", "aac", "-b:a", AUDIO_BITRATE,
    output,
  ]
  return { output, argv }
}

export type JoinCommand = { output: string; list: string; argv: string[] }

export function joinPair(first: string, second: string, output?: string): JoinCommand {
  const target = output ?? joinPath(directoryOf(first), stem(first) + "_joined.mp4")
  const list = target + ".list"
  return {
    output: target,
    list,
    argv: ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", target],
  }
}

export function concatText(paths: readonly string[]): string {
  return paths.map((path) => `file '${path.replaceAll("'", "'\\''")}'`).join("\n") + "\n"
}
