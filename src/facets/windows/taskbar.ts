import type { Item, Scalar } from "../../core/types"
import { jsonRows, type Def } from "../define"

type ShortcutRow = { name?: string; target?: string; arguments?: string }

function parseTaskbar(stdout: string): Item[] {
  const rows = jsonRows<ShortcutRow>(stdout)
  const items: Item[] = []
  for (const row of rows) {
    const name = row.name?.trim() ?? ""
    if (name === "") continue
    const a: Record<string, Scalar> = {}
    const target = row.target?.trim() ?? ""
    if (target !== "") a.target = target
    const args = row.arguments?.trim() ?? ""
    if (args !== "") a.arguments = args
    items.push({ id: `taskbar:${name}`, a })
  }
  return items
}

export const taskbar: Def = {
  mode: "observed",
  parse: parseTaskbar,
}
