import { useCallback, useEffect, useState } from "react"
import type { Box, Describe, DeviceDetail, MailShow, VerbData } from "../../src/cli/contract"
import type { ApiResult } from "../../src/cli/ctx"
import type { Scalar } from "../../src/core/types"
import { verbs, type OnlyFilter } from "./verbs"

export type { ApiResult, Box, Describe, DeviceDetail, MailShow, OnlyFilter }

async function post(argv: string[]): Promise<ApiResult> {
  const response = await fetch("/api/run", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ argv }),
  })
  const body = (await response.json()) as ApiResult & { error?: string }
  if (!response.ok) return { code: 5, out: "", err: body.error ?? response.statusText }
  return body
}

async function call<T>(argv: string[], ok: number[] = [0]): Promise<T> {
  const result = await post(argv)
  if (!ok.includes(result.code)) {
    const failure = (result.data as { error?: string } | undefined)?.error
    throw new Error(failure ?? (result.err || result.out || `exit ${result.code}`))
  }
  return result.data as T
}

export const api = {
  run: post,
  describe: () => call<VerbData["describe"]>(verbs.describe()),
  check: () => call<VerbData["check"]>(verbs.check(), [0, 1]),
  device: (id: string) => call<VerbData["devices show"]>(verbs.device(id)),
  state: (device: string, facet: string, query: string, only: OnlyFilter) =>
    call<VerbData["state list"]>(verbs.state(device, facet, query, only)),
  recipes: () => call<VerbData["recipes list"]>(verbs.recipes()),
  recipe: (id: string) => call<VerbData["recipes show"]>(verbs.recipe(id)),
  fixtures: (platform: string) => call<VerbData["fixtures list"]>(verbs.fixtures(platform)),
  fixture: (key: string) => call<VerbData["fixtures show"]>(verbs.fixture(key)),
  notes: (query: string) => call<VerbData["notes list"]>(verbs.notes(query)),
  note: (path: string) => call<VerbData["notes show"]>(verbs.note(path)),
  mail: (box: Box) => call<VerbData["box list"]>(verbs.mail.list(box)),
  mailShow: (box: Box, name: string) => call<VerbData["box show"]>(verbs.mail.show(box, name)),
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
