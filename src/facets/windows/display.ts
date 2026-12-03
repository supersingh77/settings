import type { Item } from "../../core/types"
import { jsonRows, type Def } from "../define"

type DisplayRow = {
  device?: string
  width?: number
  height?: number
  hz?: number
  bpp?: number
}

function parseDisplay(stdout: string): Item[] {
  const rows = jsonRows<DisplayRow>(stdout)
  const items: Item[] = []
  for (const row of rows) {
    const device = row.device?.trim() ?? ""
    if (!device) continue
    items.push({
      id: `display-mode:${device}`,
      a: {
        width: row.width ?? 0,
        height: row.height ?? 0,
        hz: row.hz ?? 0,
        bpp: row.bpp ?? 0,
      },
    })
  }
  return items
}

export const display: Def = {
  mode: "observed",
  parse: parseDisplay,
}
