export type Level = { mean: number | null; peak: number | null }
export type Loudness = { lufs: number | null; lra: number | null; peak: number | null }
export type Loudnorm = { input_i: string; input_tp: string; input_lra: string; input_thresh: string; offset: string }

export type LevelRow = {
  file: string
  snrDb: number | null
  noiseDb: number | null
  voiceDb: number | null
  peakDb: number | null
  lufs: number | null
  lra: number | null
  truePeak: number | null
  bodyDb: number | null
  midDb: number | null
  highDb: number | null
  problem?: string
}

export const AUDIO_EXTENSIONS = [".wav", ".m4a", ".mp3", ".flac", ".mp4", ".mkv", ".opus"]

export function audioFiles(names: readonly string[]): string[] {
  return names
    .filter((name) => AUDIO_EXTENSIONS.includes(name.slice(name.lastIndexOf(".")).toLowerCase()))
    .sort()
}

function sink(windows: boolean): string {
  return windows ? "NUL" : "-"
}

export function listDevicesCommand(): string[] {
  return ["ffmpeg", "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"]
}

export function parseDeviceList(text: string): string[] {
  const names = new Set<string>()
  for (const line of text.split("\n")) {
    if (line.includes("Alternative name")) continue
    const name = /"([^"]+)"\s+\(audio\)/.exec(line)?.[1]?.trim()
    if (name) names.add(name)
  }
  return [...names].sort()
}

export function micCommand(device: string, seconds: number, windows: boolean): string[] {
  return [
    "ffmpeg", "-hide_banner", "-v", "info", "-f", "dshow", "-i", "audio=" + device,
    "-t", String(seconds), "-af", "volumedetect", "-f", "null", sink(windows),
  ]
}

export function volumedetectCommand(
  file: string,
  windows: boolean,
  options: { start?: number; seconds?: number; filter?: string; stream?: number } = {},
): string[] {
  const segment = [
    ...(options.start === undefined ? [] : ["-ss", String(options.start)]),
    ...(options.seconds === undefined ? [] : ["-t", String(options.seconds)]),
  ]
  const mapping = options.stream === undefined ? [] : ["-map", `0:a:${options.stream}`]
  const filter = options.filter ? options.filter + ",volumedetect" : "volumedetect"
  return ["ffmpeg", "-hide_banner", "-v", "info", "-i", file, ...mapping, ...segment, "-af", filter, "-f", "null", sink(windows)]
}

export function loudnessCommand(file: string, windows: boolean, stream?: number): string[] {
  const mapping = stream === undefined ? [] : ["-map", `0:a:${stream}`]
  return ["ffmpeg", "-hide_banner", "-v", "info", "-i", file, ...mapping, "-af", "ebur128=peak=true", "-f", "null", sink(windows)]
}

function level(text: string, key: string): number | null {
  const match = new RegExp(key + ":\\s+(-?[\\d.]+|-inf)").exec(text)
  const value = match?.[1]
  if (value === undefined) return null
  return value === "-inf" ? -100 : Number(value)
}

export function parseVolumedetect(text: string): Level {
  return { mean: level(text, "mean_volume"), peak: level(text, "max_volume") }
}

function summary(text: string): string {
  const at = text.lastIndexOf("Summary:")
  return at < 0 ? text : text.slice(at)
}

export function parseLoudness(text: string): Loudness {
  const body = summary(text)
  const integrated = /\bI:\s+(-?[\d.]+|-inf) LUFS/.exec(body)?.[1]
  const range = /\bLRA:\s+(-?[\d.]+) LU/.exec(body)?.[1]
  return {
    lufs: integrated === undefined || integrated === "-inf" ? null : Number(integrated),
    lra: range === undefined ? null : Number(range),
    peak: level(body, "Peak"),
  }
}

export function parseLoudnorm(text: string): Loudnorm | null {
  const start = text.lastIndexOf("{")
  const end = text.lastIndexOf("}")
  if (start < 0 || end <= start) return null
  try {
    const data = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>
    const field = (key: string): string | null => {
      const value = data[key]
      return typeof value === "string" || typeof value === "number" ? String(value) : null
    }
    const input_i = field("input_i")
    const input_tp = field("input_tp")
    const input_lra = field("input_lra")
    const input_thresh = field("input_thresh")
    const offset = field("target_offset")
    if (input_i === null || input_tp === null || input_lra === null || input_thresh === null || offset === null) return null
    return { input_i, input_tp, input_lra, input_thresh, offset }
  } catch {
    return null
  }
}

export function failureNote(runs: readonly { code: number; err: string }[]): string | undefined {
  const failed = runs.find((run) => run.code !== 0)
  if (failed === undefined) return undefined
  const line = failed.err
    .split("\n")
    .map((text) => text.trim())
    .filter((text) => text !== "")
    .at(-1)
  return line === undefined ? `ffmpeg exited ${failed.code}` : line
}

export function captureVerdict(mean: number | null, peak: number | null): string {
  if (mean === null) return "FAILED to open"
  if (mean <= -70) return "SILENT - muted, dead, or privacy-blocked"
  if (mean <= -50) return "very quiet - raise the mic level"
  if (mean <= -30) return "quiet - usable with gain"
  if (peak !== null && peak > -3) return "hot - close to clipping"
  return "healthy"
}

export function levelsVerdict(row: LevelRow): string {
  const notes: string[] = []
  if (row.snrDb !== null) {
    if (row.snrDb < 3) notes.push("no silent lead-in - pattern not followed")
    else if (row.snrDb >= 30) notes.push("clean")
    else if (row.snrDb >= 20) notes.push("usable")
    else notes.push("NOISY")
  }
  if (row.peakDb !== null && row.peakDb > -3) notes.push("near clipping")
  if (row.lufs !== null && row.lufs < -30) notes.push("too quiet")
  if (row.highDb !== null && row.midDb !== null && row.highDb - row.midDb > 6) notes.push("harsh/sibilant")
  if (row.bodyDb !== null && row.midDb !== null && row.bodyDb - row.midDb > 12) notes.push("boomy")
  return notes.length > 0 ? notes.join(", ") : "balanced"
}