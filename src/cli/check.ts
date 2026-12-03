import { Exit } from "../core/errors"
import { lint } from "../core/lint"
import { loadSources } from "../runtime/files"
import type { CheckReport } from "./contract"
import { outcome, type Verb } from "./ctx"
import { renderCheck } from "./render"

const check: Verb = {
  name: "check",
  usage: "check [--rule name] [--json]",
  mutates: "no",
  run: async (ctx) => {
    const files = await loadSources(ctx.root)
    const only = ctx.args.values.rule?.[0]
    const violations = lint(files).filter((violation) => only === undefined || violation.group === only || violation.rule === only)
    const data: CheckReport = { files: files.length, violations }
    return outcome(violations.length ? Exit.found : Exit.ok, data, renderCheck)
  },
}

export const checkVerbs: Verb[] = [check]
