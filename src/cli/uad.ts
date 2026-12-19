import { stat } from "node:fs/promises"
import { join } from "node:path"
import { Exit, PreconditionError } from "../core/errors"
import type { Uad } from "./contract"
import { outcome, type Outcome, type Verb } from "./ctx"
import { renderUad } from "./report"
import { home } from "../runtime/home"

const uad: Verb = {
  name: "uad",
  usage: "uad [--dry-run]",
  mutates: "host",
  run: async (ctx): Promise<Outcome> => {
    const desktop = join(home(), ".local/share/applications/uad-ng.desktop")
    try {
      await stat(desktop)
    } catch {
      throw new PreconditionError("UAD-NG is not installed; install it with restore first")
    }
    const argv = ["gio", "launch", desktop]
    if (ctx.args.dryRun) return outcome(Exit.ok, { dryRun: true, argv } satisfies Uad, renderUad)
    const result = await ctx.env.run({ argv })
    const data: Uad = { argv, code: result.code, err: result.err.trim() }
    return outcome(result.code === 0 ? Exit.ok : Exit.failed, data, renderUad)
  },
}

export const uadVerbs: Verb[] = [uad]
