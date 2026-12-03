import type { Item, Scalar } from "../../core/types"
import { item, jsonRows, type Def } from "../define"

type PathAppRow = {
  name?: string
  path?: string
  version?: string
}

function parsePathApp(stdout: string): Item[] {
  const rows = jsonRows<PathAppRow>(stdout)
  const byId = new Map<string, Item>()
  for (const row of rows) {
    const name = row.name?.trim()
    const path = row.path?.trim()
    if (!name || !path) continue
    const id = `path-app:${name}`
    const o: Record<string, Scalar> = {}
    const version = row.version?.trim()
    if (version) o.version = version
    byId.set(id, item(id, { path }, o))
  }
  return [...byId.values()]
}

export const pathApp: Def = {
  mode: "observed",
  parse: parsePathApp,
}
