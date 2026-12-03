import { Exit } from "../core/errors"
import { lint } from "../core/lint"
import { loadSources } from "../runtime/files"
import type { CheckReport } from "./contract"
import type { Verb } from "./ctx"

const check: Verb = {
  name: "check",
  usage: "check [--rule name] [--json]",
  mutates: "no",
  run: async (ctx) => {
    const files = await loadSources(ctx.root)
    const only = ctx.args.values.rule?.[0]
    const violations = lint(files).filter((violation) => only === undefined || violation.group === only || violation.rule === only)
    const text = violations.length
      ? violations.map((v) => `${v.path}:${v.line} ${v.rule}: ${v.message}`).join("\n")
      : `ok, ${files.length} files`
    const data: CheckReport = { files: files.length, violations }
    return { code: violations.length ? Exit.found : Exit.ok, data, text }
  },
}

export const checkVerbs: Verb[] = [check]
