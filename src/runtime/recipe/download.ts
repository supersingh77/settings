import { createHash } from "node:crypto"
import { writeFile } from "node:fs/promises"

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"

export async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    redirect: "follow",
  })
  if (!response.ok) throw new Error(`GET ${url}: ${response.status}`)
  return response.json()
}

export function checkDigest(bytes: Uint8Array, expected: string | undefined): void {
  if (expected === undefined) return
  const actual = createHash("sha256").update(bytes).digest("hex")
  if (actual !== expected) throw new Error(`checksum mismatch: expected ${expected}, got ${actual}`)
}

export async function download(url: string, destination: string, sha256?: string): Promise<void> {
  if (!url.startsWith("https://")) throw new Error(`refusing to download over a non-https url: ${url}`)
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT },
    redirect: "follow",
  })
  if (!response.ok || response.body === null) throw new Error(`GET ${url}: ${response.status}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  checkDigest(bytes, sha256)
  await writeFile(destination, bytes)
}
