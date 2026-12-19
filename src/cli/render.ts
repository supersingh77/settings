import { itemLine } from "../core/browse"
import type { Recipe } from "../core/recipe"
import type {
  CheckReport,
  Describe,
  DeviceDetail,
  Fixture,
  FixtureSummary,
  MailAcked,
  MailEntry,
  MailPut,
  MailShow,
  MailSource,
  StateListing,
  VerbData,
  WantAdded,
  WantRemoved,
  Written,
} from "./contract"

const join = (lines: readonly string[]): string => lines.join("\n")

export const renderCheck = (data: CheckReport): string =>
  data.violations.length
    ? join(data.violations.map((v) => `${v.path}:${v.line} ${v.rule}: ${v.message}`))
    : `ok, ${data.files} files`

export const renderDescribe = (data: Describe): string =>
  join([
    "verbs:",
    ...data.verbs.map((verb) => `  ${verb.usage}  [mutates: ${verb.mutates}]`),
    `devices: ${data.devices.map((d) => d.id).join(", ") || "none"}`,
    `facets: ${data.facets.map((facet) => `${facet.platform}:${facet.name}`).join(", ") || "none"}`,
    "use --json for flags, exit codes, environment and schemas",
  ])

export const renderDevices = (data: VerbData["devices list"]): string =>
  join(data.devices.map(({ device }) => `${device.id}  ${device.platform}  ${device.facets.length} facets`))

export const renderDeviceDetail = (data: DeviceDetail): string =>
  join(Object.entries(data.counts).map(([facet, count]) => `${facet}  ${count}`))

export const renderState = (data: StateListing): string => join(data.items.map(itemLine))

export const renderRecipes = (data: VerbData["recipes list"]): string => join(data.recipes)

export const renderRecipe = (data: { recipe: Recipe }): string => JSON.stringify(data.recipe, null, 2)

export const renderNotes = (data: VerbData["notes list"]): string =>
  join(data.notes.map((note) => `${note.path}  ${note.title}`))

export const renderNote = (data: VerbData["notes show"]): string => data.note.body

export const renderFixtures = (data: { fixtures: FixtureSummary[] }): string => join(data.fixtures.map((ref) => ref.path))

export const renderFixture = (data: { fixture: Fixture }): string => data.fixture.raw

export const renderWritten = (data: Written): string =>
  data.written.length ? join(data.written.map((path) => `wrote ${path}`)) : "no fixtures found"

export const renderWantAdded = (data: WantAdded): string => `added ${data.added.id} to ${data.path}`

export const renderWantRemoved = (data: WantRemoved): string => `removed ${data.removed} from ${data.path}`

export const renderMailList =
  (label: string) =>
  (data: { entries: MailEntry[] }): string =>
    join(data.entries.map((entry) => `${entry.name}  ${entry.kind}`)) || `${label} is empty`

export const renderMailShow = (data: MailShow): string => data.text

export const renderMailPut = (data: MailPut): string => `wrote ${data.path}`

export const renderMailAcked = (data: MailAcked): string => `removed ${data.path}`

export const renderMailSource = (data: MailSource): string => {
  if (data.dryRun) return (data.argv ?? []).join(" ")
  if (data.code !== undefined) return data.err || "git archive failed"
  const wrote = `wrote ${data.target ?? ""}`
  return data.uncommitted ? `${wrote}\nwarning: ${data.uncommitted} uncommitted change(s) are not in the archive; commit first` : wrote
}
