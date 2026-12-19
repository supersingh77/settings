import { useCallback, useEffect, useState } from "react"
import { z } from "zod"
import type { Box, Describe, DeviceDetail, MailShow, VerbData } from "../../src/cli/contract"
import { webSchemas, type WebVerb } from "../../src/cli/schemas"
import type { ApiResult } from "../../src/cli/ctx"
import type { Scalar } from "../../src/core/types"
import { verbs, type OnlyFilter } from "./verbs"

export type { ApiResult, Box, Describe, DeviceDetail, MailShow, OnlyFilter }

const ApiResultSchema = z.object({ code: z.number(), out: z.string(), err: z.string(), data: z.unknown().optional() })
const FailureSchema = z.object({ error: z.string() })

async function post(argv: string[]): Promise<ApiResult> {
  let response: Response
  try {
    response = await fetch("/api/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ argv }),
    })
  } catch {
    return { code: 5, out: "", err: "cannot reach the console server; is `bun run web` still running?" }
  }
  const body: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    const failure = FailureSchema.safeParse(body)
    return { code: 5, out: "", err: failure.success ? failure.data.error : response.statusText }
  }
  const parsed = ApiResultSchema.safeParse(body)
  return parsed.success ? parsed.data : { code: 5, out: "", err: "unexpected response from /api/run" }
}

async function call<K extends WebVerb>(verb: K, argv: string[], ok: number[] = [0]): Promise<VerbData[K]> {
  const result = await post(argv)
  if (!ok.includes(result.code)) {
    const failure = FailureSchema.safeParse(result.data)
    throw new Error(failure.success ? failure.data.error : result.err || result.out || `exit ${result.code}`)
  }
  const parsed = webSchemas[verb].safeParse(result.data)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new Error(`unexpected ${verb} response: ${issue?.path.join(".") ?? ""} ${issue?.message ?? ""}`.trim())
  }
  return parsed.data as VerbData[K]
}

export const api = {
  run: post,
  describe: () => call("describe", verbs.describe()),
  check: () => call("check", verbs.check(), [0, 1]),
  device: (id: string) => call("devices show", verbs.device(id)),
  state: (device: string, facet: string, query: string, only: OnlyFilter) =>
    call("state list", verbs.state(device, facet, query, only)),
  recipes: () => call("recipes list", verbs.recipes()),
  recipe: (id: string) => call("recipes show", verbs.recipe(id)),
  fixtures: (platform: string) => call("fixtures list", verbs.fixtures(platform)),
  fixture: (key: string) => call("fixtures show", verbs.fixture(key)),
  notes: (query: string) => call("notes list", verbs.notes(query)),
  note: (path: string) => call("notes show", verbs.note(path)),
  mail: (box: Box) => call("box list", verbs.mail.list(box)),
  mailShow: (box: Box, name: string) => call("box show", verbs.mail.show(box, name)),
}

export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>()
  const [error, setError] = useState<string | undefined>()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    load().then(
      (value) => {
        if (live) {
          setData(value)
          setError(undefined)
        }
      },
      (failure: unknown) => {
        if (live) setError(failure instanceof Error ? failure.message : String(failure))
      },
    )
    return () => {
      live = false
    }
  }, [load, tick])
  const reload = useCallback(() => setTick((value) => value + 1), [])
  return { data, error, reload }
}

export function useDebounced<T>(value: T, ms = 200): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

export function formatRecord(record: Record<string, Scalar | Scalar[]> | undefined): string {
  if (!record) return ""
  return Object.entries(record)
    .map(([key, value]) => `${key}=${Array.isArray(value) ? value.join(",") : String(value)}`)
    .join("  ")
}
