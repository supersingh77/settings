import { UsageError } from "../core/errors"
import { booleanByName, booleanKeys, isValueFlag, type BooleanFlag } from "./flags"

export type Args = Record<BooleanFlag, boolean> & {
  verb: string | undefined
  positional: string[]
  values: Record<string, string[]>
}

function isFlagWord(word: string): boolean {
  return booleanByName.has(word) || (word.startsWith("--") && isValueFlag(word.slice(2).split("=")[0] ?? ""))
}

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = {
    ...(Object.fromEntries(booleanKeys.map((key) => [key, false])) as Record<BooleanFlag, boolean>),
    verb: undefined,
    positional: [],
    values: {},
  }
  const words = [...argv]
  while (words.length > 0) {
    const word = words.shift() as string
    const boolean = booleanByName.get(word)
    if (boolean) {
      args[boolean] = true
    } else if (word.startsWith("--")) {
      const [name = "", inline] = word.slice(2).split(/=(.*)/s)
      if (!isValueFlag(name)) throw new UsageError(`unknown flag ${word}`)
      const value = inline ?? words.shift()
      if (value === undefined || (inline === undefined && isFlagWord(value))) throw new UsageError(`${word} needs a value`)
      args.values[name] = [...(args.values[name] ?? []), value]
    } else if (args.verb === undefined) {
      args.verb = word
    } else {
      args.positional.push(word)
    }
  }
  return args
}

export function verbName(args: Args): string {
  return args.help || args.verb === undefined ? "describe" : args.verb
}
