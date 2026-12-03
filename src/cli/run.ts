import { DevError, Exit, UsageError, WrongForm } from "../core/errors"
import type { Env } from "../core/facet"
import { loadRepo } from "../runtime/recipes"
import { parseArgs, verbName } from "./args"
import type { Io, Outcome } from "./ctx"
import { catalog, verbNamed } from "./verbs"

export type Policy = "open" | "web"

export type Deps = { root: string; io: Io; env: Env; policy?: Policy }

function emit(outcome: Outcome, json: boolean, io: Io): void {
  if (json) {
    io.out(JSON.stringify(outcome.data))
    if (outcome.text) io.err(outcome.text)
  } else if (outcome.text) {
    io.out(outcome.text)
  }
}

export async function run(argv: readonly string[], deps: Deps): Promise<number> {
  const json = argv.includes("--json")
  try {
    const args = parseArgs(argv)
    const name = verbName(args)
    const verb = verbNamed(name)
    if (!verb) throw new UsageError(`unknown verb ${name}`)
    if (deps.policy === "web" && verb.mutates === "host" && !args.dryRun) {
      throw new UsageError(`${verb.name} changes the host; this front end only runs it with --dry-run`)
    }
    const repo = await loadRepo(deps.root)
    const outcome = await verb.run({ root: deps.root, args, io: deps.io, env: deps.env, repo, catalog }).catch((error: unknown) => {
      throw error instanceof WrongForm ? new UsageError(`usage: ${verb.usage}`) : error
    })
    emit(outcome, json, deps.io)
    return outcome.code
  } catch (error) {
    const code = error instanceof DevError ? error.code : Exit.internal
    const message = error instanceof Error ? error.message : String(error)
    if (json) deps.io.out(JSON.stringify({ error: message, code }))
    deps.io.err(message)
    return code
  }
}
