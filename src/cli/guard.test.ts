import { describe, expect, test } from "bun:test"
import { argvOf, sameOrigin, trustedHost } from "./guard"

function post(headers: Record<string, string>, body = "{}"): Request {
  return new Request("http://127.0.0.1:4173/api/run", { method: "POST", headers, body })
}

describe("trustedHost", () => {
  test("loopback hosts are trusted with or without a port", () => {
    for (const host of ["localhost:4173", "127.0.0.1:4173", "[::1]:4173", "localhost"]) {
      expect(trustedHost(post({ host }), [])).toBe(true)
    }
  })

  test("other hosts are refused unless listed", () => {
    expect(trustedHost(post({ host: "evil.test:4173" }), [])).toBe(false)
    expect(trustedHost(post({ host: "evil.test:4173" }), ["evil.test"])).toBe(true)
    expect(trustedHost(post({ host: "localhost.evil.test" }), [])).toBe(false)
  })

  test("a malformed host is refused", () => {
    expect(trustedHost(post({ host: "bad host" }), [])).toBe(false)
  })
})

describe("sameOrigin", () => {
  test("a missing origin passes and a matching or loopback origin passes", () => {
    expect(sameOrigin(post({ host: "localhost:4173" }))).toBe(true)
    expect(sameOrigin(post({ host: "localhost:4173", origin: "http://localhost:4173" }))).toBe(true)
    expect(sameOrigin(post({ host: "localhost:4173", origin: "http://127.0.0.1:5173" }))).toBe(true)
  })

  test("a foreign or unparsable origin is refused", () => {
    expect(sameOrigin(post({ host: "localhost:4173", origin: "http://evil.test" }))).toBe(false)
    expect(sameOrigin(post({ host: "localhost:4173", origin: "nonsense" }))).toBe(false)
  })
})

describe("argvOf", () => {
  const body = (text: string) => post({ "content-type": "application/json" }, text)

  test("a string array is returned", async () => {
    expect(await argvOf(body('{"argv":["describe","--json"]}'))).toEqual(["describe", "--json"])
  })

  test("malformed or mistyped bodies give undefined instead of throwing", async () => {
    for (const text of ["{oops", "null", "[]", '{"argv":[]}', '{"argv":"describe"}', '{"argv":["a",1]}']) {
      expect(await argvOf(body(text))).toBeUndefined()
    }
  })
})
