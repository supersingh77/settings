import type { Item } from "../../core/types"
import { jsonRows, type Def } from "../define"

type SteamRow = {
  path?: string
  registered?: boolean
  apps?: number
}

function parseSteam(stdout: string): Item[] {
  const rows = jsonRows<SteamRow>(stdout)
  const items: Item[] = []
  for (const row of rows) {
    if (!row.path) continue
    items.push({
      id: `steam-lib:${row.path}`,
      a: { registered: Boolean(row.registered) },
      o: { apps: typeof row.apps === "number" ? row.apps : 0 },
    })
  }
  return items
}

export const steam: Def = {
  mode: "observed",
  parse: parseSteam,
}
