import { parseFrontMatter, splitRefs } from "../frontmatter"
import { parseJsonl } from "../store"
import type { Item } from "../types"
import type { Rule, SourceFile, Violation } from "./types"

const LINK = /\[[^\]]*\]\(([^)\s]+)\)/g
const STAMP = /\bUpdated:\s*\d{4}-\d{2}-\d{2}/
const BYTES = /\b\d{6,}\s*bytes\b/i
const MIN_VALUE = 4

function stateItems(files: readonly SourceFile[]): Item[] {
  const items: Item[] = []
  for (const file of files.filter((f) => /^data\/devices\/[^/]+\/state\/.+\.jsonl$/.test(f.path))) {
    try {
      items.push(...parseJsonl(file.text, file.path))
    } catch {
      continue
    }
  }
  return items
}

function observedValues(items: readonly Item[]): Set<string> {
  const values = new Set<string>()
  for (const item of items) {
    for (const value of Object.values(item.o ?? {})) {
      const text = String(value)
      if (text.length >= MIN_VALUE && /\d/.test(text)) values.add(text)
    }
  }
  return values
}

function resolveLink(from: string, target: string): string {
  const parts = from.split("/").slice(0, -1)
  for (const part of target.split("/")) {
    if (part === "..") parts.pop()
    else if (part !== ".") parts.push(part)
  }
  return parts.join("/")
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

export const notes: Rule = (files) => {
  const violations: Violation[] = []
  const items = stateItems(files)
  const ids = new Set(items.map((item) => item.id))
  const observed = [...observedValues(items)]
  const paths = new Set(files.map((file) => file.path))
  const fail = (path: string, message: string) => {
    violations.push({ rule: "notes", path, line: 1, message })
  }
  for (const file of files.filter((f) => f.path.startsWith("notes/") && f.path.endsWith(".md"))) {
    if (/\d{4}-\d{2}-\d{2}/.test(file.path)) fail(file.path, "note names must not carry dates")
    const front = parseFrontMatter(file.text)
    if (!front || !("refs" in front.head)) {
      fail(file.path, "missing front matter with a refs line")
      continue
    }
    for (const ref of splitRefs(front.head.refs)) {
      if (!ids.has(ref) && !paths.has(ref)) fail(file.path, `ref ${ref} does not resolve`)
    }
    for (const [, target] of file.text.matchAll(LINK)) {
      const path = (target ?? "").split("#")[0] ?? ""
      if (path === "" || /^[a-z]+:/.test(path)) continue
      if (!paths.has(resolveLink(file.path, path))) fail(file.path, `link ${target} does not resolve`)
    }
    if (STAMP.test(file.text)) fail(file.path, "notes must not carry an Updated: stamp; Git history has it")
    if (BYTES.test(file.text)) fail(file.path, "notes must not restate byte counts; describe the behaviour instead")
    for (const value of observed) {
      if (new RegExp(`(?<![\\w.])${escaped(value)}(?![\\w])`).test(front.body)) {
        fail(file.path, `restates observed value ${value} from the state store; read it with state list`)
      }
    }
  }
  return violations
}
