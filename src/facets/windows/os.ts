import type { Item, Scalar } from "../../core/types"
import { item, jsonDoc, type Def } from "../define"

type OsRow = {
  displayVersion?: string
  build?: string
  productName?: string
}

function parseOs(stdout: string): Item[] {
  const row = jsonDoc<OsRow>(stdout)
  if (row === undefined) return []
  const a: Record<string, Scalar> = {}
  if (row.displayVersion) a.displayVersion = row.displayVersion
  if (row.build) a.build = row.build
  const o: Record<string, Scalar> = {}
  if (row.productName) o.productName = row.productName
  return [item("os:windows", a, o)]
}

export const os: Def = {
  mode: "observed",
  parse: parseOs,
}
