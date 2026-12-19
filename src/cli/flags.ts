import docs from "./docs.json"

export const BOOLEAN_FLAGS = {
  json: { names: ["--json"] },
  dryRun: { names: ["--dry-run"] },
  strict: { names: ["--strict"] },
  yes: { names: ["--yes"] },
  help: { names: ["--help", "-h"] },
} as const

export const VALUE_FLAGS = [
  "facet", "device", "query", "only", "platform", "rule", "set",
  "to", "from", "kind", "subject", "ref", "body",
  "seconds", "track", "duration", "target", "offset", "drift",
] as const

export type BooleanFlag = keyof typeof BOOLEAN_FLAGS
export type ValueFlag = (typeof VALUE_FLAGS)[number]

const VALUE_SET = new Set<string>(VALUE_FLAGS)

export const booleanKeys = Object.keys(BOOLEAN_FLAGS) as BooleanFlag[]

export const booleanByName = new Map<string, BooleanFlag>(
  booleanKeys.flatMap((key) => BOOLEAN_FLAGS[key].names.map((name): [string, BooleanFlag] => [name, key])),
)

export function isValueFlag(name: string): name is ValueFlag {
  return VALUE_SET.has(name)
}

export function flagDocs(): Record<string, string> {
  return docs.flags
}
