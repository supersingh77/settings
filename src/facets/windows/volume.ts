import type { Item } from "../../core/types"
import { jsonRows, type Def } from "../define"

type VolumeRow = {
  letter?: string
  label?: string
  type?: string
  totalGb?: number
  freeGb?: number
}

function parseVolume(stdout: string): Item[] {
  const rows = jsonRows<VolumeRow>(stdout)
  const items: Item[] = []
  for (const row of rows) {
    const letter = row.letter?.trim()
    if (!letter) continue
    items.push({
      id: `volume:${letter}`,
      a: {
        label: row.label ?? "",
        type: row.type ?? "Unknown",
        totalGb: typeof row.totalGb === "number" ? row.totalGb : 0,
      },
      o: {
        freeGb: typeof row.freeGb === "number" ? row.freeGb : 0,
      },
    })
  }
  return items
}

export const volume: Def = {
  mode: "observed",
  parse: parseVolume,
}
