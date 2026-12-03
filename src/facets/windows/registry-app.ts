import type { Item, Scalar } from "../../core/types"
import { jsonRows, type Def } from "../define"

type ArpRow = {
  name?: string
  version?: string
}

export function normalizeAppName(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+(?:version\s+)?v?\d+(?:\.\d+)+(?=\s|$)/gi, "")
    .replace(/\s+-\s*$/g, "")
    .trim()
}

function parseArp(stdout: string): Item[] {
  const rows = jsonRows<ArpRow>(stdout)
  const byId = new Map<string, Item>()
  for (const row of rows) {
    const cleanRaw = (row.name ?? "").replace(/\u0000/g, "").trim()
    if (!cleanRaw) continue
    const key = normalizeAppName(cleanRaw) || cleanRaw
    const id = `reg:${key}`
    if (byId.has(id)) continue
    const o: Record<string, Scalar> = { raw: cleanRaw }
    const version = row.version?.trim()
    if (version) o.version = version
    byId.set(id, { id, a: {}, o })
  }
  return [...byId.values()]
}

export const registryApp: Def = {
  mode: "observed",
  parse: parseArp,
}
