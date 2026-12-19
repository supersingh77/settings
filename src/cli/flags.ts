import docs from "./docs.json"

export const BOOLEAN_FLAGS = {
  json: { names: ["--json"] },
  dryRun: { names: ["--dry-run"] },
  strict: { names: ["--strict"] },
  parallel: { names: ["--parallel"] },
  yes: { names: ["--yes"] },
  help: { names: ["--help", "-h"] },
} as const

export type BooleanFlag = keyof typeof BOOLEAN_FLAGS
type DocumentedFlag = keyof typeof docs.flags
type ValueFlagName<T extends string> = T extends `--${infer Name}` ? Name : never
type BooleanFlagName = ValueFlagName<(typeof BOOLEAN_FLAGS)[BooleanFlag]["names"][number]>
export type ValueFlag = Exclude<ValueFlagName<DocumentedFlag>, BooleanFlagName>

export const booleanKeys = Object.keys(BOOLEAN_FLAGS) as BooleanFlag[]

export const booleanByName = new Map<string, BooleanFlag>(
  booleanKeys.flatMap((key) => BOOLEAN_FLAGS[key].names.map((name): [string, BooleanFlag] => [name, key])),
)

export const VALUE_FLAGS = Object.keys(docs.flags)
  .filter((name) => !booleanByName.has(name))
  .map((name) => name.slice(2)) as ValueFlag[]

const VALUE_SET = new Set<string>(VALUE_FLAGS)

export function isValueFlag(name: string): name is ValueFlag {
  return VALUE_SET.has(name)
}

export function flagDocs(): Record<string, string> {
  return docs.flags
}
