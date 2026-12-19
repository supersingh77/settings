import { z } from "zod"
import { Exit } from "../core/errors"
import { SCANNED_DIRS, SCANNED_FILES, ruleDocs } from "../core/lint"
import { Recipe } from "../core/recipe"
import { Device, Item, MessageHead, Plan, Task, TaskPlan } from "../core/types"
import { facets } from "../facets"
import { listDevices } from "../runtime/files"
import type { Describe } from "./contract"
import { outcome, type Verb } from "./ctx"
import docs from "./docs.json"
import { flagDocs } from "./flags"
import { policyDocs } from "./policy"
import { renderDescribe } from "./render"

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
      exit: docs.exit,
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
