export const BOOLEAN_FLAGS = {
  json: { names: ["--json"], about: "one JSON document on stdout, human text on stderr" },
  dryRun: { names: ["--dry-run"], about: "probe and plan, never execute or write" },
  strict: { names: ["--strict"], about: "count observed values as drift" },
  yes: { names: ["--yes"], about: "allow destructive steps" },
  help: { names: ["--help", "-h"], about: "show usage for a verb, or describe when none" },
} as const

export const VALUE_FLAGS = {
  facet: "narrow to a facet, repeatable",
  device: "choose a device instead of matching the hostname",
  query: "filter a listing by text",
  only: "state list: asserted or observed",
  platform: "fixtures list: windows, linux or android",
  rule: "check: report one lint rule or group only",
  set: "want add: attribute as key=value, repeatable",
  to: "outbox put: recipient id",
  from: "outbox put: sender id, defaults to the hostname",
  kind: "outbox put: message kind, defaults to note",
  subject: "outbox put: lowercase slug for the file name",
  ref: "outbox put: item or path the message refers to, repeatable",
  body: "outbox put: message text, defaults to stdin",
  seconds: "media mic: seconds to record",
  track: "media: audio stream index; mix instead takes audio-index=gain-db, repeatable",
  duration: "media trim: length from the start as seconds or HH:MM:SS",
  target: "media normalize/plan: loudness target in LUFS, default -18",
  offset: "media mix: audio-index=milliseconds, negative advances the track",
  drift: "media mix: audio-index=ppm, positive speeds the track up",
} as const satisfies Record<string, string>

export type BooleanFlag = keyof typeof BOOLEAN_FLAGS
export type ValueFlag = keyof typeof VALUE_FLAGS

export const booleanKeys = Object.keys(BOOLEAN_FLAGS) as BooleanFlag[]

export const booleanByName = new Map<string, BooleanFlag>(
  booleanKeys.flatMap((key) => BOOLEAN_FLAGS[key].names.map((name): [string, BooleanFlag] => [name, key])),
)

export function isValueFlag(name: string): name is ValueFlag {
  return Object.hasOwn(VALUE_FLAGS, name)
}

export function flagDocs(): Record<string, string> {
  return {
    ...Object.fromEntries(booleanKeys.map((key) => [BOOLEAN_FLAGS[key].names[0], BOOLEAN_FLAGS[key].about])),
    ...Object.fromEntries(Object.entries(VALUE_FLAGS).map(([name, about]) => [`--${name}`, about])),
  }
}
