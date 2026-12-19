export type TrackRole = "silent" | "desktop" | "mic"

export type MeasuredTrack = {
  stream: number
  title?: string
  lufs: number | null
  lra: number | null
  truePeak: number | null
}

export type PlannedTrack = MeasuredTrack & {
  role: TrackRole
  gainDb: number | null
  offsetMs?: number | null
  driftPpm?: number | null
}

export type MixPlan = {
  targetLufs: number
  tracks: PlannedTrack[]
  command: string
}

const DESKTOP_TITLE = /\b(desktop|system|game|music|browser|pc)\b/i
const SILENT_LUFS = -69
const MIC_UNDER_DB = 3
const DESKTOP_UNDER_DB = 12
const SECOND_MIC_UNDER_DB = 2

function clampGain(db: number): number {
  return Math.round(Math.max(-60, Math.min(24, db)) * 10) / 10
}

export function classifyTrack(track: MeasuredTrack, totalStreams: number): TrackRole {
  if (track.lufs === null || track.lufs <= SILENT_LUFS) return "silent"
  if (track.title && DESKTOP_TITLE.test(track.title)) return "desktop"
  if (!track.title && track.stream === 0 && totalStreams >= 3) return "desktop"
  return "mic"
}

export function planMix(
  file: string,
  measured: readonly MeasuredTrack[],
  targetLufs = -18,
  alignments: ReadonlyMap<number, { offsetMs: number | null; driftPpm: number | null }> = new Map(),
  gaps: ReadonlyMap<number, number> = new Map(),
): MixPlan {
  const roles = measured.map((track) => classifyTrack(track, measured.length))
  const liveMics = measured.filter((_, i) => roles[i] === "mic")
  const micHeadroom = liveMics.length >= 2 ? -1 : 0
  const primaryGain = clampGain(targetLufs + micHeadroom - (liveMics[0]?.lufs ?? 0))
  const tracks: PlannedTrack[] = measured.map((track, i) => {
    const role = roles[i] ?? "silent"
    if (role === "silent" || track.lufs === null) return { ...track, role, gainDb: null }
    if (role === "desktop") {
      return { ...track, role, gainDb: clampGain(targetLufs - DESKTOP_UNDER_DB - track.lufs) }
    }
    const isPrimary = liveMics[0]?.stream === track.stream
    const align = isPrimary ? undefined : alignments.get(track.stream)
    const gap = gaps.get(track.stream)
    const gainDb = isPrimary
      ? primaryGain
      : gap === undefined
        ? clampGain(targetLufs + micHeadroom - SECOND_MIC_UNDER_DB - track.lufs)
        : clampGain(primaryGain + gap - MIC_UNDER_DB)
    return {
      ...track,
      role,
      gainDb,
      offsetMs: align?.offsetMs ?? undefined,
      driftPpm: align?.driftPpm ?? undefined,
    }
  })
  return { targetLufs, tracks, command: planCommand(file, tracks) }
}

export function planCommand(file: string, tracks: readonly PlannedTrack[]): string {
  const quoted = `"${file}"`
  const live = tracks.filter((track) => track.role !== "silent" && track.gainDb !== null)
  if (live.length === 0) return `# no measurable audio in ${quoted}`
  if (live.length === 1) {
    const only = live[0]!
    return `bun run dev media gain ${quoted} ${only.gainDb ?? 0} --track ${only.stream}`
  }
  const parts = [`bun run dev media mix ${quoted}`]
  for (const track of live) parts.push(`--track ${track.stream}=${track.gainDb}`)
  for (const track of live) {
    if (track.offsetMs !== undefined && track.offsetMs !== null && track.offsetMs !== 0) {
      parts.push(`--offset ${track.stream}=${track.offsetMs}`)
    }
    if (track.driftPpm !== undefined && track.driftPpm !== null && track.driftPpm !== 0) {
      parts.push(`--drift ${track.stream}=${track.driftPpm}`)
    }
  }
  return parts.join(" ")
}

export function shiftGains(tracks: readonly PlannedTrack[], deltaDb: number): PlannedTrack[] {
  return tracks.map((track) => (track.gainDb === null ? track : { ...track, gainDb: clampGain(track.gainDb + deltaDb) }))
}
