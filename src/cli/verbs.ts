import { boxVerbs } from "./boxes"
import { browseVerbs } from "./browse"
import { checkVerbs } from "./check"
import type { Verb, VerbInfo } from "./ctx"
import { describeVerbs } from "./describe"
import { dshVerbs } from "./dsh"
import { fixtureVerbs } from "./fixtures"
import { maintenanceVerbs } from "./maintenance"
import { mediaVerbs } from "./media"
import { shellVerbs } from "./shell"
import { syncVerbs } from "./sync"
import { uadVerbs } from "./uad"
import { wantVerbs } from "./want"

export const verbs: Verb[] = [
  ...describeVerbs,
  ...checkVerbs,
  ...syncVerbs,
  ...maintenanceVerbs,
  ...mediaVerbs,
  ...shellVerbs,
  ...uadVerbs,
  ...dshVerbs,
  ...wantVerbs,
  ...fixtureVerbs,
  ...boxVerbs,
  ...browseVerbs,
]

export const catalog: VerbInfo[] = verbs.map(({ name, usage, mutates }) => ({ name, usage, mutates }))

export function verbNamed(name: string): Verb | undefined {
  return verbs.find((verb) => verb.name === name)
}
