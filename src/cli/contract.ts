import type { Note, NoteSummary } from "../core/browse"
import type { Violation } from "../core/lint/types"
import type { Recipe } from "../core/recipe"
import type { Device, Item, MessageHead, Task } from "../core/types"
import type { VerbInfo } from "./ctx"

export type Box = "inbox" | "outbox"

export type Describe = {
  verbs: VerbInfo[]
  flags: Record<string, string>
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

export type VerbData = {
  describe: Describe
  check: CheckReport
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
