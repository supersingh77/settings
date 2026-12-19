import { Exit, UsageError } from "../core/errors"
import { capture, compare, restore } from "../core/pipeline"
import { destructiveSteps, managedOnly, pending } from "../core/plan"
import type { Capture, Drift, Restore } from "./contract"
import { outcome, type Verb } from "./ctx"
import { deltaLines, renderCapture, renderDrift, renderRestore } from "./report"
import { targetOf } from "./target"

const drift: Verb = {
  name: "drift",
  usage: "drift [device] [facet...] [--strict] [--parallel] [--json]",
  mutates: "no",
  run: async (ctx) => {
    const { device, facets } = await targetOf(ctx)
    const deltas = await compare(ctx.env, device, facets, { strict: ctx.args.strict, parallel: ctx.args.parallel }, ctx.repo)
    const drifted = pending(deltas)
    const data: Drift = { device: device.id, drifted, deltas }
    return outcome(drifted ? Exit.found : Exit.ok, data, renderDrift)
  },
}

const captureVerb: Verb = {
  name: "capture",
  usage: "capture [device] [facet...] [--dry-run] [--json]",
  mutates: "repo",
  run: async (ctx) => {
    const { device, facets } = await targetOf(ctx)
    const deltas = await capture(ctx.env, device, facets, ctx.args.dryRun, ctx.repo)
    const data: Capture = { device: device.id, dryRun: ctx.args.dryRun, deltas }
    return outcome(Exit.ok, data, renderCapture)
  },
}

const restoreVerb: Verb = {
  name: "restore",
  usage: "restore [device] [facet...] [--dry-run] [--strict] [--yes] [--json]",
  mutates: "host",
  run: async (ctx) => {
    const { device, facets } = await targetOf(ctx)
    const options = { strict: ctx.args.strict, dryRun: ctx.args.dryRun }
    if (!ctx.args.dryRun && !ctx.args.yes) {
      const preview = await restore(ctx.env, device, facets, { ...options, dryRun: true }, ctx.repo)
      const risky = destructiveSteps(preview.plan)
      if (risky.length > 0) {
        throw new UsageError(`destructive steps need --yes: ${risky.map((step) => step.id).join(", ")}`)
      }
    }
    const result = await restore(ctx.env, device, facets, options, ctx.repo)
    const manual = deltaLines(result.remaining.filter((delta) => !delta.managed)).map((line) => `manual: ${line}`)
    if (ctx.args.dryRun) {
      const data: Restore = { dryRun: true, manual, ...result }
      return outcome(result.plan.steps.length ? Exit.found : Exit.ok, data, renderRestore)
    }
    const failed = result.results.some((entry) => entry.code !== 0)
    const converged = !failed && !pending(managedOnly(result.remaining))
    const data: Restore = { dryRun: false, converged, manual, ...result }
    return outcome(converged ? Exit.ok : Exit.failed, data, renderRestore)
  },
}

export const syncVerbs: Verb[] = [drift, captureVerb, restoreVerb]
