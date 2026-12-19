import { expect, test } from "bun:test"
import { AntigravityReleases, antigravityLatest, expand, GithubRelease, githubLatest, matchAsset, parseDigest } from "./recipe"

const release = {
  tag_name: "v1.2.3",
  assets: [
    { name: "checksums.txt", browser_download_url: "https://example.test/sums" },
    { name: "app-linux-x86_64.AppImage", browser_download_url: "https://example.test/app" },
  ],
}

test("templates expand only known values", () => {
  expect(expand("{home}/.local/bin/app", { home: "/home/toy" })).toBe("/home/toy/.local/bin/app")
  expect(expand("{missing}/x", { home: "/home/toy" })).toBe("{missing}/x")
})

test("assets match by exact name or by prefix and suffix", () => {
  expect(matchAsset(release, { name: "checksums.txt" })).toBe("https://example.test/sums")
  expect(matchAsset(release, { prefix: "app-linux", suffix: ".AppImage" })).toBe("https://example.test/app")
  expect(matchAsset(release, { name: "absent" })).toBe("")
})

test("github releases strip v from the tag and require an asset", () => {
  expect(githubLatest(release, { prefix: "app-linux", suffix: ".AppImage" })).toEqual({
    version: "1.2.3",
    url: "https://example.test/app",
  })
  expect(() => githubLatest(release, { name: "absent" })).toThrow()
})

test("antigravity releases use version and execution id", () => {
  const result = antigravityLatest(
    [{ version: "2.0.0", execution_id: "42" }],
    "https://example.test/{version}-{execution}/app.tar.gz",
  )
  expect(result).toEqual({ version: "2.0.0-42", url: "https://example.test/2.0.0-42/app.tar.gz" })
  expect(() => antigravityLatest([], "x")).toThrow()
})

const HASH = "a".repeat(64)

test("a rule with only a prefix or only a suffix still matches", () => {
  expect(matchAsset(release, { prefix: "app-linux" })).toBe("https://example.test/app")
  expect(matchAsset(release, { suffix: ".AppImage" })).toBe("https://example.test/app")
  expect(matchAsset(release, {})).toBe("")
})

test("github releases carry the asset sha256 when the api provides one", () => {
  const signed = { tag_name: "v1.0.0", assets: [{ name: "a", browser_download_url: "https://example.test/a", digest: `sha256:${HASH.toUpperCase()}` }] }
  expect(githubLatest(signed, { name: "a" })).toEqual({ version: "1.0.0", url: "https://example.test/a", sha256: HASH })
  const unsigned = { tag_name: "v1.0.0", assets: [{ name: "a", browser_download_url: "https://example.test/a", digest: null }] }
  expect(githubLatest(unsigned, { name: "a" })).toEqual({ version: "1.0.0", url: "https://example.test/a" })
})

test("only well-formed sha256 digests are accepted", () => {
  expect(parseDigest(`sha256:${HASH}`)).toBe(HASH)
  for (const bad of [undefined, null, "", "md5:abc", "sha256:abc", `sha512:${HASH}`, `sha256:${HASH}zz`]) {
    expect(parseDigest(bad)).toBeUndefined()
  }
})

test("release payloads are validated and numeric execution ids are accepted", () => {
  expect(GithubRelease.safeParse({ tag_name: 5 }).success).toBe(false)
  expect(GithubRelease.safeParse({ tag_name: "v1", assets: "x" }).success).toBe(false)
  const parsed = AntigravityReleases.parse([{ version: "2.0.0", execution_id: 42 }])
  expect(antigravityLatest(parsed, "https://example.test/{version}-{execution}").version).toBe("2.0.0-42")
  expect(AntigravityReleases.safeParse({}).success).toBe(false)
})
