import { UsageError } from "../core/errors"
import type { Ctx } from "./ctx"

export function boundedNumber(raw: string, min: number, max: number, message: string): number {
  const value = Number(raw)
  if (raw.trim() === "" || !Number.isFinite(value) || value < min || value > max) throw new UsageError(message)
  return value
}

export function positive(ctx: Ctx, key: string, fallback: number): number {
  const raw = ctx.args.values[key]?.[0]
  if (raw === undefined) return fallback
  return boundedNumber(raw, Number.MIN_VALUE, Number.POSITIVE_INFINITY, `--${key} needs a positive number`)
}

export function gainDb(value: string): number {
  return boundedNumber(value, -60, 24, "media gain needs dB from -60 to 24")
}

export function lufs(ctx: Ctx): number {
  const raw = ctx.args.values.target?.[0]
  if (raw === undefined) return -18
  return boundedNumber(raw, -40, -5, "--target needs LUFS from -40 to -5")
}
