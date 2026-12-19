import { z } from "zod"
import { Recipe } from "../core/recipe"
import { Device, Item, MessageHead, Task } from "../core/types"
import type { VerbData } from "./contract"

const text = z.string()
const strings = z.array(text)
const labels = z.record(text, text)

const VerbInfo = z.object({ name: text, usage: text, mutates: z.enum(["no", "repo", "host"]) })
const Violation = z.object({ rule: text, path: text, line: z.number(), message: text, group: text.optional() })
const FixtureSummary = z.object({ platform: text, facet: text, name: text, path: text })
const NoteSummary = z.object({ path: text, title: text, refs: strings })
const MailEntry = z.object({
  name: text,
  kind: z.enum(["request", "result", "note", "file", "unreadable"]).optional(),
  id: text.optional(),
  from: text.optional(),
  to: text.optional(),
  refs: strings.optional(),
})

const Describe = z.object({
  verbs: z.array(VerbInfo),
  flags: labels,
  env: labels,
  exit: labels,
  devices: z.array(z.object({ id: text, platform: text, facets: strings })),
  facets: z.array(z.object({ platform: text, name: text })),
  lint: labels,
  scanned: strings,
  schemas: z.record(text, z.unknown()),
})

export const webSchemas = {
  describe: Describe,
  check: z.object({ files: z.number(), violations: z.array(Violation) }),
  "devices show": z.object({ device: Device, tasks: z.array(Task), counts: z.record(text, z.number()) }),
  "state list": z.object({ device: text, facet: text, total: z.number(), items: z.array(Item) }),
  "recipes list": z.object({ recipes: strings }),
  "recipes show": z.object({ recipe: Recipe }),
  "fixtures list": z.object({ fixtures: z.array(FixtureSummary) }),
  "fixtures show": z.object({ fixture: FixtureSummary.extend({ raw: text, golden: text }) }),
  "notes list": z.object({ notes: z.array(NoteSummary) }),
  "notes show": z.object({ note: NoteSummary.extend({ body: text }) }),
  "box list": z.object({ entries: z.array(MailEntry) }),
  "box show": z.object({ name: text, text, head: MessageHead.optional(), body: text.optional() }),
} satisfies { [K in keyof VerbData as K extends "devices list" ? never : K]: z.ZodType<VerbData[K]> }

export type WebVerb = keyof typeof webSchemas
