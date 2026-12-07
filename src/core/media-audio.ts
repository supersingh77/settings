import type { Loudnorm } from "./audio"
import type { MediaCommand } from "./media"
import { AUDIO_BITRATE, VIDEO_CONTAINERS, directoryOf, extensionOf, joinPath, stem } from "./media"

function audioTarget(file: string, output: string | undefined, suffix: string): string {
  const extension = VIDEO_CONTAINERS.includes(extensionOf(file)) ? extensionOf(file) : ".m4a"
  return output ?? joinPath(directoryOf(file), stem(file) + suffix + extension)
}

function audioMapping(video: boolean, stream: number | undefined): string[] {
  return [
    ...(video ? ["-map", "0:v?"] : []),
    ...(stream === undefined ? ["-map", "0:a"] : ["-map", `0:a:${stream}`]),
  ]
}

function faststart(path: string): string[] {
  const extension = extensionOf(path)
  return extension === ".mp4" || extension === ".mov" ? ["-movflags", "+faststart"] : []
}

function loudnormFilter(target: number, measured?: Loudnorm): string {
  const base = `loudnorm=I=${target}:TP=-1.5:LRA=11`
  if (measured === undefined) return base + ":print_format=json"
  return `${base}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.offset}:linear=true`
}

export function loudnormMeasure(file: string, target: number, sink: string, stream?: number): string[] {
  const mapping = stream === undefined ? [] : ["-map", `0:a:${stream}`]
  return ["ffmpeg", "-hide_banner", "-v", "info", "-i", file, ...mapping, "-af", loudnormFilter(target), "-f", "null", sink]
}

export function normalizeAudio(file: string, target: number, measured: Loudnorm, output?: string, stream?: number): MediaCommand {
  const targetPath = audioTarget(file, output, "_normalized")
  const video = VIDEO_CONTAINERS.includes(extensionOf(targetPath))
  const argv = [
    "ffmpeg", "-y", "-i", file,
    ...audioMapping(video, stream),
    ...(video ? ["-c:v", "copy"] : []),
    "-af", loudnormFilter(target, measured), "-c:a", "aac", "-b:a", AUDIO_BITRATE,
    ...faststart(targetPath), targetPath,
  ]
  return { output: targetPath, argv }
}

export function gainAudio(file: string, gainDb: number, output?: string, stream?: number): MediaCommand {
  const target = audioTarget(file, output, "_gained")
  const video = VIDEO_CONTAINERS.includes(extensionOf(target))
  const argv = [
    "ffmpeg", "-y", "-i", file,
    ...audioMapping(video, stream),
    ...(video ? ["-c:v", "copy"] : []),
    "-af", `volume=${gainDb}dB`, "-c:a", "aac", "-b:a", AUDIO_BITRATE,
    ...faststart(target), target,
  ]
  return { output: target, argv }
}
