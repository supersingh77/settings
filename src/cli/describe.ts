import { z } from "zod"
import { Exit } from "../core/errors"
import { SCANNED_DIRS, SCANNED_FILES, ruleDocs } from "../core/lint"
import { Recipe } from "../core/recipe"
import { Device, Item, MessageHead, Plan, Task, TaskPlan } from "../core/types"
import { facets } from "../facets"
import { listDevices } from "../runtime/files"
import type { Describe } from "./contract"
import { outcome, type Verb } from "./ctx"
import { flagDocs } from "./flags"
import { policyDocs } from "./policy"
import { renderDescribe } from "./render"

const EXIT_CODES = {
  0: "ran, nothing to report",
  1: "ran, found differences or violations",
  2: "bad usage or invalid input",
  3: "probe or precondition failed",
  4: "a step failed or the host did not converge",
  5: "internal error",
}

const describe: Verb = {
  name: "describe",
  usage: "describe [--json]",
  mutates: "no",
  run: async (ctx) => {
    const devices = await listDevices(ctx.root)
    const data: Describe = {
      verbs: ctx.catalog,
      flags: flagDocs(),
      env: { DEV_POLICY: policyDocs },
      exit: EXIT_CODES,
      devices: devices.map((device) => ({ id: device.id, platform: device.platform, facets: device.facets })),
      facets: facets.map((facet) => ({ platform: facet.platform, name: facet.name })),
      lint: ruleDocs,
      scanned: [...SCANNED_DIRS, ...SCANNED_FILES],
      schemas: {
        item: z.toJSONSchema(Item),
        device: z.toJSONSchema(Device),
        task: z.toJSONSchema(Task),
        recipe: z.toJSONSchema(Recipe),
        plan: z.toJSONSchema(Plan),
        taskPlan: z.toJSONSchema(TaskPlan),
        message: z.toJSONSchema(MessageHead),
      },
    }
    return outcome(Exit.ok, data, renderDescribe)
  },
}

export const describeVerbs: Verb[] = [describe]
