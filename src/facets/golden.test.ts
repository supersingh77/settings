import { expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { formatJsonl } from "../core/store"
import { listFiles } from "../runtime/files"
import { facets } from "./index"

const FACET_MODULE = /^src\/facets\/([a-z]+)\/([a-z0-9-]+)\.ts$/

const root = join(import.meta.dir, "..", "..")

test("facet names are unique per platform", () => {
  const names = facets.map((facet) => `${facet.platform}/${facet.name}`)
  expect(new Set(names).size).toBe(names.length)
})

test("every facet module is registered under its own platform and file name", async () => {
  const files = await listFiles(root, "src/facets")
  const modules = files.flatMap((path) => FACET_MODULE.exec(path)?.slice(1, 3) ?? [])
  const pairs = Array.from({ length: modules.length / 2 }, (_, index) => `${modules[index * 2]}/${modules[index * 2 + 1]}`)
  const registered = facets.map((facet) => `${facet.platform}/${facet.name}`)
  expect(registered.toSorted()).toEqual(pairs.filter((pair) => !pair.endsWith(".test")).toSorted())
})

test("every script facet runs a script that exists", async () => {
  const device = { id: "d", platform: "windows", match: {}, facets: [], ignore: [] } as never
  for (const facet of facets.filter((entry) => entry.platform === "windows")) {
    const argv = facet.command(device, { home: "", recipes: [] }).argv
    const script = argv.find((word) => word.endsWith(".ps1"))
    if (script) expect(await Bun.file(join(root, script)).exists()).toBe(true)
  }
})

for (const facet of facets) {
  test(`${facet.platform}/${facet.name} parses every recorded fixture to its golden file`, async () => {
    const dir = `data/fixtures/${facet.platform}/${facet.name}`
    const inputs = (await listFiles(root, dir)).filter((path) => path.endsWith(".txt"))
    expect(inputs.length).toBeGreaterThan(0)
    for (const input of inputs) {
      const raw = await readFile(join(root, input), "utf8")
      const golden = await readFile(join(root, input.replace(/\.txt$/, ".golden.jsonl")), "utf8")
      expect(formatJsonl(facet.parse(raw), input)).toBe(golden)
    }
  })
}
