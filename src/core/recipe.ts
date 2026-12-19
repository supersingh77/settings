import { z } from "zod"

const Template = z.string().min(1)
const Asset = z.strictObject({
  name: z.string().min(1).optional(),
  prefix: z.string().min(1).optional(),
  suffix: z.string().min(1).optional(),
})
const Source = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("github"), repo: z.string().min(1), asset: Asset }),
  z.strictObject({ kind: z.literal("antigravity"), api: z.string().min(1), download: Template }),
])
const Paths = z.strictObject({
  install: Template,
  version: Template,
  launcher: Template.optional(),
  desktop: Template.optional(),
  icon: Template.optional(),
})
const Install = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("tarball"), replace: z.string().min(1), verify: z.string().min(1) }),
  z.strictObject({ kind: z.literal("appimage") }),
  z.strictObject({ kind: z.literal("binary") }),
])
const Icon = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("file"), source: Template }),
  z.strictObject({ kind: z.literal("asar"), asar: Template, entry: z.string().min(1) }),
  z.strictObject({ kind: z.literal("url"), url: z.string().min(1) }),
])
const Launcher = z.strictObject({
  env: z.array(z.tuple([z.string(), z.string()])),
  command: z.string().min(1),
})

export const Recipe = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  source: Source,
  paths: Paths,
  install: Install,
  launcher: Launcher.optional(),
  icon: Icon.optional(),
  desktop: z.array(z.tuple([z.string(), z.string()])).optional(),
})
export type Recipe = z.infer<typeof Recipe>

export function expand(template: string, values: Record<string, string>): string {
  let text = template
  for (const [key, value] of Object.entries(values)) text = text.replaceAll("{" + key + "}", value)
  return text
}

const ReleaseAsset = z.object({
  name: z.string().optional(),
  browser_download_url: z.string().optional(),
  digest: z.string().nullish(),
})
export const GithubRelease = z.object({ tag_name: z.string().optional(), assets: z.array(ReleaseAsset).optional() })
export type Release = z.infer<typeof GithubRelease>
export type AssetRule = { name?: string; prefix?: string; suffix?: string }
export type Latest = { version: string; url: string; sha256?: string }

function findAsset(release: Release, rule: AssetRule): z.infer<typeof ReleaseAsset> | undefined {
  if (rule.name === undefined && rule.prefix === undefined && rule.suffix === undefined) return undefined
  return (release.assets ?? []).find((asset) => {
    if (!asset.browser_download_url) return false
    const name = asset.name ?? ""
    if (rule.name !== undefined) return name === rule.name
    return name.startsWith(rule.prefix ?? "") && name.endsWith(rule.suffix ?? "")
  })
}

export function matchAsset(release: Release, rule: AssetRule): string {
  return findAsset(release, rule)?.browser_download_url ?? ""
}

export function parseDigest(digest: string | null | undefined): string | undefined {
  return /^sha256:([0-9a-f]{64})$/i.exec(digest ?? "")?.[1]?.toLowerCase()
}

export function githubLatest(release: Release, rule: AssetRule): Latest {
  const version = (release.tag_name ?? "").replace(/^v/, "")
  const asset = findAsset(release, rule)
  const url = asset?.browser_download_url ?? ""
  if (version === "" || url === "") throw new Error("release has no version or no matching asset")
  const sha256 = parseDigest(asset?.digest)
  return sha256 === undefined ? { version, url } : { version, url, sha256 }
}

const ExecutionId = z.union([z.string(), z.number()]).transform(String)
export const AntigravityReleases = z.array(
  z.object({ version: z.string().optional(), execution_id: ExecutionId.optional() }),
)
export type AntigravityRelease = z.infer<typeof AntigravityReleases>[number]

export function antigravityLatest(
  releases: readonly AntigravityRelease[],
  template: string,
): Latest {
  const newest = releases[0]
  if (!newest?.version || newest.execution_id === undefined) throw new Error("release list is empty")
  const version = newest.version + "-" + newest.execution_id
  return { version, url: expand(template, { version: newest.version, execution: newest.execution_id }) }
}
