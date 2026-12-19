import { diff, ignored } from "./diff"
import { PreconditionError, ProbeError } from "./errors"
import { failureSummary, type Change, type Env, type Facet, type Repo, type RunResult } from "./facet"
import { type Delta, plan } from "./plan"
import { formatJsonl, parseJsonl, sortItems } from "./store"
import { type Device, Item, type Plan, type Step } from "./types"

export type StepResult = { step: Step; code: number; err: string }
export type RestoreResult = { plan: Plan; results: StepResult[]; remaining: Delta[] }
export type CompareOptions = { strict: boolean; parallel?: boolean }

export const PROBE_CONCURRENCY = 3

export function statePath(device: string, facet: string): string {
  return `data/devices/${device}/state/${facet}.jsonl`
}

export async function probe(env: Env, device: Device, facet: Facet, repo: Repo): Promise<Item[]> {
  const result = await env.run(facet.command(device, repo))
  if (result.code !== 0) {
    throw new ProbeError(`${facet.name}: ${failureSummary(result)}`)
  }
  let items: Item[]
  try {
    items = sortItems(facet.parse(result.out).map((item) => Item.parse(item)))
    formatJsonl(items, facet.name)
  } catch (error) {
    throw new ProbeError(`${facet.name}: ${error instanceof Error ? error.message : error}`)
  }
  return items.filter((item) => !ignored(item.id, device.ignore))
}

export async function readState(env: Env, device: Device, facet: Facet): Promise<Item[]> {
  const path = statePath(device.id, facet.name)
  const text = await env.read(path)
  if (text === null) throw new PreconditionError(`${path}: missing, run capture first`)
  return parseJsonl(text, path)
}

async function probeAll(env: Env, device: Device, facets: readonly Facet[], repo: Repo): Promise<Item[][]> {
  const settled: PromiseSettledResult<Item[]>[] = new Array(facets.length)
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < facets.length) {
      const at = next++
      const facet = facets[at] as Facet
      settled[at] = await probe(env, device, facet, repo).then(
        (value) => ({ status: "fulfilled", value }),
        (reason: unknown) => ({ status: "rejected", reason }),
      )
    }
  }
  await Promise.all(Array.from({ length: Math.min(PROBE_CONCURRENCY, facets.length) }, worker))
  return settled.map((entry) => {
    if (entry.status === "rejected") throw entry.reason
    return entry.value
  })
}

export async function compare(
  env: Env,
  device: Device,
  facets: readonly Facet[],
  options: CompareOptions,
  repo: Repo,
): Promise<Delta[]> {
  const probed = options.parallel ? await probeAll(env, device, facets, repo) : undefined
  const deltas: Delta[] = []
  for (const [index, facet] of facets.entries()) {
    const have = probed ? (probed[index] as Item[]) : await probe(env, device, facet, repo)
    const want = await readState(env, device, facet)
    const changes = diff(want, have, { strict: options.strict, ignore: device.ignore })
    deltas.push({ facet: facet.name, managed: facet.mode === "managed", changes })
  }
  return deltas
}

export async function capture(
  env: Env,
  device: Device,
  facets: readonly Facet[],
  dryRun: boolean,
  repo: Repo,
): Promise<Delta[]> {
  const captured: { facet: Facet; path: string; have: Item[]; changes: Change[] }[] = []
  for (const facet of facets) {
    const path = statePath(device.id, facet.name)
    const have = await probe(env, device, facet, repo)
    const text = await env.read(path)
    const before = text === null ? [] : parseJsonl(text, path)
    const changes = diff(before, have, { strict: true, ignore: device.ignore })
    captured.push({ facet, path, have, changes })
  }
  if (!dryRun) {
    for (const entry of captured) await env.write(entry.path, formatJsonl(entry.have, entry.path))
  }
  return captured.map(({ facet, changes }) => ({ facet: facet.name, managed: facet.mode === "managed", changes }))
}

async function executeStep(env: Env, repo: Repo, step: Step): Promise<RunResult> {
  if (step.recipe !== undefined) {
    const recipe = repo.recipes.find((entry) => entry.id === step.recipe)
    if (!recipe) return { code: 3, out: "", err: `no recipe ${step.recipe}` }
    return env.install(recipe, step.action ?? "install")
  }
  return env.run({ argv: step.argv ?? [], needs: step.needs, stream: true })
}

export async function restore(
  env: Env,
  device: Device,
  facets: readonly Facet[],
  options: CompareOptions & { dryRun: boolean },
  repo: Repo,
): Promise<RestoreResult> {
  const deltas = await compare(env, device, facets, options, repo)
  const planned = plan(device, deltas, facets, repo)
  if (options.dryRun || planned.steps.length === 0) {
    return { plan: planned, results: [], remaining: deltas }
  }
  const results: StepResult[] = []
  const total = planned.steps.length
  for (const [index, step] of planned.steps.entries()) {
    const label = step.argv?.join(" ") ?? `recipe ${step.action ?? "install"} ${step.recipe ?? ""}`
    env.say(`[${index + 1}/${total}] ${step.id}: ${label}`)
    const run = await executeStep(env, repo, step)
    const err = failureSummary(run)
    results.push({ step, code: run.code, err })
    if (run.code !== 0) return { plan: planned, results, remaining: deltas }
  }
  const remaining = await compare(env, device, facets, options, repo)
  return { plan: planned, results, remaining }
}
