import { Exit, UsageError } from "../core/errors"
import { failureSummary } from "../core/facet"
import { planTasks } from "../core/tasks"
import { loadTasks } from "../runtime/files"
import type { Maintenance, StepOutcome } from "./contract"
import { outcome, type Outcome, type Verb } from "./ctx"
import { renderMaintenance, stepOutcomeLine } from "./report"
import { deviceOf } from "./target"

function maintenance(group: "update" | "cleanup"): Verb {
  return {
    name: group,
    usage: `${group} [device] [--dry-run] [--json] [--yes]`,
    mutates: "host",
    run: async (ctx): Promise<Outcome> => {
      const device = await deviceOf(ctx, ctx.args.positional)
      const tasks = await loadTasks(ctx.root, device.id)
      const planned = planTasks(device.id, tasks, group)
      if (ctx.args.dryRun) {
        const data: Maintenance = { dryRun: true, ...planned }
        return outcome(Exit.ok, data, renderMaintenance)
      }
      const risky = planned.steps.filter((step) => step.destructive)
      if (risky.length > 0 && !ctx.args.yes) {
        throw new UsageError(`destructive tasks need --yes: ${risky.map((step) => step.id).join(", ")}`)
      }
      const results: StepOutcome[] = []
      const total = planned.steps.length
      for (const [index, step] of planned.steps.entries()) {
        ctx.env.say(`[${index + 1}/${total}] ${step.id}: ${step.argv.join(" ")}`)
        const result = await ctx.env.run({ argv: step.argv, needs: step.needs, stream: true })
        const entry = { id: step.id, code: result.code, err: failureSummary(result) }
        results.push(entry)
        ctx.env.say(`[${index + 1}/${total}] ${stepOutcomeLine(entry)}`)
      }
      const failed = results.some((entry) => entry.code !== 0)
      const data: Maintenance = { dryRun: false, ...planned, results }
      return outcome(failed ? Exit.failed : Exit.ok, data, renderMaintenance)
    },
  }
}

export const maintenanceVerbs: Verb[] = [maintenance("update"), maintenance("cleanup")]
