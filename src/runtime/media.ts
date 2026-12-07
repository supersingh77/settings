import { existsSync } from "node:fs"

const MACHINE_WIDE = "C:\\Program Files\\FFmpeg\\bin\\ffmpeg.exe"
const MACHINE_WIDE_PROBE = "C:\\Program Files\\FFmpeg\\bin\\ffprobe.exe"

export function isWindows(): boolean {
  return process.platform === "win32"
}

export function ffmpegArgv(argv: readonly string[]): string[] {
  const rest = argv.slice(1)
  if (!isWindows()) return ["toolbox", "run", "ffmpeg", ...rest]
  return [existsSync(MACHINE_WIDE) ? MACHINE_WIDE : "ffmpeg", ...rest]
}

export function ffprobeArgv(argv: readonly string[]): string[] {
  const rest = argv.slice(1)
  if (!isWindows()) return ["toolbox", "run", "ffprobe", ...rest]
  return [existsSync(MACHINE_WIDE_PROBE) ? MACHINE_WIDE_PROBE : "ffprobe", ...rest]
}
