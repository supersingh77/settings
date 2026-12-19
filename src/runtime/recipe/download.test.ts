import { createHash } from "node:crypto"
import { expect, test } from "bun:test"
import { checkDigest, download } from "./download"

const bytes = new TextEncoder().encode("payload")
const hash = createHash("sha256").update(bytes).digest("hex")

test("a matching or absent digest passes", () => {
  expect(() => checkDigest(bytes, hash)).not.toThrow()
  expect(() => checkDigest(bytes, undefined)).not.toThrow()
})

test("a different digest is refused with both hashes in the message", () => {
  const wrong = "0".repeat(64)
  expect(() => checkDigest(bytes, wrong)).toThrow(`expected ${wrong}, got ${hash}`)
})

test("downloads refuse plain http before any request is made", async () => {
  await expect(download("http://example.test/x", "/nonexistent/x")).rejects.toThrow("non-https")
})
