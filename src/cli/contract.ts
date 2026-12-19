import type { Note, NoteSummary } from "../core/browse"
import type { Violation } from "../core/lint/types"
import type { Recipe } from "../core/recipe"
import type { RestoreResult } from "../core/pipeline"
import type { Delta } from "../core/plan"
import type { LevelRow } from "../core/audio"
import type { PlannedTrack } from "../core/media-plan"
import type { Device, Item, MessageHead, Task, TaskPlan } from "../core/types"
import type { VerbInfo } from "./ctx"

export type Box = "inbox" | "outbox"

export type Describe = {
  verbs: VerbInfo[]
  flags: Record<string, string>
  env: Record<string, string>
  exit: Record<string, string>
  devices: { id: string; platform: string; facets: string[] }[]
  facets: { platform: string; name: string }[]
  lint: Record<string, string>
  scanned: string[]
  schemas: Record<string, unknown>
}

export type CheckReport = { files: number; violations: Violation[] }
export type DeviceDetail = { device: Device; tasks: Task[]; counts: Record<string, number> }
export type StateListing = { device: string; facet: string; total: number; items: Item[] }
export type FixtureSummary = { platform: string; facet: string; name: string; path: string }
export type Fixture = FixtureSummary & { raw: string; golden: string }
export type MailEntry = { name: string; kind?: MessageHead["kind"] | "file" | "unreadable" } & Partial<Omit<MessageHead, "kind">>
export type MailShow = { name: string; text: string; head?: MessageHead; body?: string }

export type DeviceRow = { device: Device; counts: Record<string, number> }
export type Drift = { device: string; drifted: boolean; deltas: Delta[] }
export type Capture = { device: string; dryRun: boolean; deltas: Delta[] }
export type Restore = RestoreResult & { dryRun: boolean; manual: string[]; converged?: boolean }
export type StepOutcome = { id: string; code: number; err: string }
export type Maintenance = TaskPlan & { dryRun: boolean; results?: StepOutcome[] }
export type ShellChanges = { dryRun: boolean; changes: string[] }
export type Uad = { dryRun?: boolean; argv: string[]; code?: number; err?: string }
export type DshStart = { dryRun?: boolean; running?: boolean; pid?: number; url: string; argv?: string[]; log?: string }
export type DshStop = { dryRun?: boolean; running?: number; stopped?: boolean }
export type Written = { written: string[] }
export type WantAdded = { added: Item; path: string }
export type WantRemoved = { removed: string; path: string }
export type MediaCommandData = { dryRun?: boolean; output?: string; list?: string; offsetMs?: number; argv?: string[]; argvSecond?: string[]; code?: number; err?: string }
export type MicReading = { device: string; code: number; mean: number | null; peak: number | null }
export type MicData = { dryRun?: boolean; devices: string[]; seconds: number; argvs?: string[][]; readings?: MicReading[] }
export type LevelsData = { dryRun?: boolean; files: string[]; argvs?: string[][]; rows?: LevelRow[] }
export type AlignData = {
  dryRun?: boolean
  file: string
  refTrack: number
  targetTrack: number
  argvs?: string[][]
  silent?: "ref" | "target" | "both"
  offsetMs?: number | null
  driftPpm?: number | null
  correlation?: number | null
  residualMs?: number | null
  durationSec?: number
}
export type PlanData = {
  dryRun?: boolean
  file: string
  targetLufs: number
  argvs?: string[][]
  tracks?: PlannedTrack[]
  command?: string
  predictedLufs?: number | null
}
export type MailPut = { id: string; path: string }
export type MailAcked = { acked: string; path: string }
export type MailSource = { dryRun?: boolean; target?: string; uncommitted?: number; argv?: string[]; code?: number; err?: string }

export type VerbData = {
  describe: Describe
  check: CheckReport
  "devices list": { devices: DeviceRow[] }
  "devices show": DeviceDetail
  "state list": StateListing
  "recipes list": { recipes: string[] }
  "recipes show": { recipe: Recipe }
  "fixtures list": { fixtures: FixtureSummary[] }
  "fixtures show": { fixture: Fixture }
  "notes list": { notes: NoteSummary[] }
  "notes show": { note: Note }
  "box list": { entries: MailEntry[] }
  "box show": MailShow
}
