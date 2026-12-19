import { DevError, Exit, UsageError, WrongForm } from "../core/errors"
import type { Env } from "../core/facet"
import { loadRepo } from "../runtime/recipes"
import { parseArgs, verbName } from "./args"
import type { Io, Outcome } from "./ctx"
import { refusal, type Policy } from "./policy"
import { catalog, verbNamed } from "./verbs"

export type Deps = { root: string; io: Io; env: Env; policy?: Policy }

function emit(outcome: Outcome, json: boolean, io: Io): void {
  const text = outcome.render()
  if (json) {
    io.out(JSON.stringify(outcome.data))
    if (text) io.err(text)
  } else if (text) {
    io.out(text)
  }
}

export async function run(argv: readonly string[], deps: Deps): Promise<number> {
  const json = argv.includes("--json")
  try {
    const args = parseArgs(argv)
    if (args.help && args.verb !== undefined) {
      const target = verbNamed(args.verb)
      if (!target) throw new UsageError(`unknown verb ${args.verb}`)
      emit({ code: Exit.ok, data: { name: target.name, usage: target.usage, mutates: target.mutates }, render: () => `usage: ${target.usage}` }, json, deps.io)
      return Exit.ok
    }
    const name = verbName(args)
    const verb = verbNamed(name)
    if (!verb) throw new UsageError(`unknown verb ${name}`)
    const refused = refusal(deps.policy ?? "open", verb, args)
    if (refused !== undefined) throw new UsageError(refused)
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
