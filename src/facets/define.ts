import type { Facet } from "../core/facet"
import type { Item, Platform, Scalar } from "../core/types"

export type Def = Omit<Facet, "name" | "platform" | "command" | "plan"> & {
  command?: Facet["command"]
  plan?: Facet["plan"]
}

export function build(platform: Platform, name: string, def: Def): Facet {
  if (def.command === undefined && platform !== "windows") throw new Error(`${platform}/${name}: needs an explicit command`)
  const script = `src/facets/${platform}/${name}.ps1`
  return {
    name,
    platform,
    mode: def.mode,
    command: def.command ?? (() => ({ argv: ["pwsh", "-NoProfile", "-File", script] })),
    parse: def.parse,
    plan: def.plan ?? (() => []),
  }
}

export function jsonDoc<T>(stdout: string): T | undefined {
  const trimmed = stdout.trim()
  return trimmed === "" ? undefined : (JSON.parse(trimmed) as T)
}

export function jsonRows<T>(stdout: string): T[] {
  const doc = jsonDoc<T | T[]>(stdout)
  if (doc === undefined) return []
  return Array.isArray(doc) ? doc : [doc]
}

export function item(id: string, a: Record<string, Scalar | Scalar[]>, o: Record<string, Scalar> = {}): Item {
  return Object.keys(o).length > 0 ? { id, a, o } : { id, a }
}
