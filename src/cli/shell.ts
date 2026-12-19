import { readFile, readdir, readlink, unlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Exit } from "../core/errors"
import { isRetiredLink, withBashrcHook, withProfileHook } from "../core/hooks"
import type { ShellChanges } from "./contract"
import { outcome, type Ctx, type Outcome, type Verb } from "./ctx"
import { renderShell } from "./report"
import { isMissing } from "../runtime/files"
import { home as homeDir } from "../runtime/home"

async function updateFile(ctx: Ctx, path: string, transform: (text: string) => string, mustExist: boolean, changes: string[]): Promise<void> {
  let current = ""
  try {
    current = await readFile(path, "utf8")
  } catch (error) {
    if (!isMissing(error)) throw error
    if (mustExist) return
  }
  const next = transform(current)
  if (next === current) return
  changes.push(`${ctx.args.dryRun ? "would update" : "update"} ${path}`)
  if (!ctx.args.dryRun) await writeFile(path, next)
}

const shell: Verb = {
  name: "shell",
  usage: "shell [--dry-run]",
  mutates: "host",
  run: async (ctx): Promise<Outcome> => {
    const home = homeDir()
    const changes: string[] = []
    await updateFile(ctx, join(home, ".bashrc"), (text) => withBashrcHook(text, ctx.root), false, changes)
    await updateFile(ctx, join(home, ".bash_profile"), withProfileHook, true, changes)
    const bin = join(home, ".local/bin")
    let names: string[] = []
    try {
      names = await readdir(bin)
    } catch {
      names = []
    }
    for (const name of names) {
      const path = join(bin, name)
      let target = ""
      try {
        target = await readlink(path)
      } catch {
        continue
      }
      if (!isRetiredLink(name, target)) continue
      changes.push(`${ctx.args.dryRun ? "would remove" : "remove"} ${path}`)
      if (!ctx.args.dryRun) await unlink(path)
    }
    const data: ShellChanges = { dryRun: ctx.args.dryRun, changes }
    return outcome(Exit.ok, data, renderShell)
  },
}

export const shellVerbs: Verb[] = [shell]
