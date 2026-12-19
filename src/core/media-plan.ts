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
): MixPlan {
  const roles = measured.map((track) => classifyTrack(track, measured.length))
  const liveMics = measured.filter((_, i) => roles[i] === "mic")
  const liveTracks = measured.filter((_, i) => roles[i] !== "silent")
  const micHeadroom = liveMics.length >= 2 ? -1 : 0
  const tracks: PlannedTrack[] = measured.map((track, i) => {
    const role = roles[i] ?? "silent"
    if (role === "silent" || track.lufs === null) return { ...track, role, gainDb: null }
    if (role === "desktop") {
      const desktopTarget = liveMics.length > 0 ? targetLufs - 12 : targetLufs
      return { ...track, role, gainDb: clampGain(desktopTarget - track.lufs) }
    }
    const isPrimary = liveMics[0]?.stream === track.stream
    const align = isPrimary ? undefined : alignments.get(track.stream)
    const desired = targetLufs + micHeadroom + (isPrimary ? 0 : -2)
    return {
      ...track,
      role,
      gainDb: clampGain(desired - track.lufs),
      offsetMs: align?.offsetMs ?? undefined,
      driftPpm: align?.driftPpm ?? undefined,
    }
  })
  const command = buildSuggestedCommand(file, tracks, liveTracks, targetLufs)
  return { targetLufs, tracks, command }
}

function buildSuggestedCommand(
  file: string,
  tracks: readonly PlannedTrack[],
  liveTracks: readonly MeasuredTrack[],
  targetLufs: number,
): string {
  const quoted = `"${file}"`
  if (liveTracks.length === 0) return `# no measurable audio in ${quoted}`
  if (liveTracks.length === 1) {
    const only = tracks.find((t) => t.stream === liveTracks[0]?.stream)
    return `bun run dev media gain ${quoted} ${only?.gainDb ?? 0} --track ${only?.stream ?? 0}`
  }
  const active = tracks.filter((t) => t.role !== "silent" && t.gainDb !== null)
  const parts = [`bun run dev media mix ${quoted}`]
  for (const t of active) parts.push(`--track ${t.stream}=${t.gainDb}`)
  for (const t of active) {
    if (t.offsetMs !== undefined && t.offsetMs !== null && t.offsetMs !== 0) {
      parts.push(`--offset ${t.stream}=${t.offsetMs}`)
    }
    if (t.driftPpm !== undefined && t.driftPpm !== null && t.driftPpm !== 0) {
      parts.push(`--drift ${t.stream}=${t.driftPpm}`)
    }
  }
  void targetLufs
  return parts.join(" ")
}
