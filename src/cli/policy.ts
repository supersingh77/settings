import { UsageError } from "../core/errors"
import type { Args } from "./args"
import type { Verb } from "./ctx"

export type Policy = "open" | "web" | "agent"

const WHO: Record<Exclude<Policy, "open">, string> = {
  web: "this front end",
  agent: "an agent session",
}

export const policyDocs = "open when unset, agent or web; agent and web run host-changing verbs only with --dry-run"

export function parsePolicy(value: string | undefined): Policy {
  if (value === undefined || value === "open") return "open"
  if (value === "web" || value === "agent") return value
  throw new UsageError(`DEV_POLICY must be open, agent or web, got ${value === "" ? "an empty value" : value}`)
}

export function refusal(policy: Policy, verb: Verb, args: Pick<Args, "dryRun" | "positional">): string | undefined {
  if (policy === "open" || verb.mutates !== "host" || args.dryRun || verb.readOnly?.(args)) return undefined
  return `${verb.name} changes the host; ${WHO[policy]} only runs it with --dry-run`
}
