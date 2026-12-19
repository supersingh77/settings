export const ALIGN_SAMPLE_RATE = 1000
export const ALIGN_RENDER_RATE = 4000
const MAX_LAG_MS = 500
const ENV_WINDOW_MS = 10
const SILENCE_PEAK = 1e-4
const MIN_WINDOW_CORR = 0.5
const WINDOW_MS = 15000
const WINDOW_COUNT = 20
const MIN_WINDOWS_FOR_DRIFT = 6
const MIN_DRIFT_SIGMA = 3

export type AlignResult = {
  silent?: "ref" | "target" | "both"
  offsetMs: number | null
  driftPpm: number | null
  correlation: number | null
  durationSec: number
}

export function envelopeCommand(file: string, stream: number, output: string): string[] {
  return [
    "ffmpeg", "-hide_banner", "-v", "error", "-y",
    "-i", file, "-map", `0:a:${stream}`,
    "-ac", "1", "-ar", String(ALIGN_RENDER_RATE), "-f", "f32le", output,
  ]
}

export function rmsEnvelope(pcm: Float32Array, sampleRate = ALIGN_RENDER_RATE): Float32Array {
  const n = pcm.length
  if (n === 0) return new Float32Array(0)
  const w = Math.max(1, Math.min(Math.round((ENV_WINDOW_MS / 1000) * sampleRate), n))
  const stride = Math.max(1, Math.round(sampleRate / ALIGN_SAMPLE_RATE))
  const prefix = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) {
    const sample = pcm[i] ?? 0
    prefix[i + 1] = (prefix[i] ?? 0) + sample * sample
  }
  const count = Math.max(0, Math.floor(n / stride))
  const out = new Float32Array(count)
  const half = Math.floor(w / 2)
  for (let i = 0; i < count; i++) {
    const centre = i * stride
    const lo = Math.max(0, centre - half)
    const hi = Math.min(n, lo + w)
    const sum = (prefix[hi] ?? 0) - (prefix[lo] ?? 0)
    out[i] = Math.sqrt(sum / Math.max(1, hi - lo))
  }
  return out
}

function peakOf(values: Float32Array): number {
  let max = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i] ?? 0
    if (v > max) max = v
  }
  return max
}

export function correlateSlice(
  ref: Float32Array,
  target: Float32Array,
  start: number,
  length: number,
  maxLag: number,
): { lag: number; corr: number } {
  const end = Math.min(start + length, ref.length, target.length)
  const lo = Math.max(0, start)
  const count = end - lo
  if (count <= maxLag * 2) return { lag: 0, corr: 0 }
  const iStart = lo + maxLag
  const iEnd = end - maxLag
  const span = iEnd - iStart
  if (span <= 0) return { lag: 0, corr: 0 }
  let sumA = 0
  for (let i = iStart; i < iEnd; i++) sumA += ref[i] ?? 0
  const meanA = sumA / span
  let varA = 0
  for (let i = iStart; i < iEnd; i++) {
    const d = (ref[i] ?? 0) - meanA
    varA += d * d
  }
  if (varA <= 1e-18) return { lag: 0, corr: 0 }
  let bestLag = 0
  let bestCorr = -1
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    let sumB = 0
    for (let i = iStart; i < iEnd; i++) sumB += target[i + lag] ?? 0
    const meanB = sumB / span
    let num = 0
    let varB = 0
    for (let i = iStart; i < iEnd; i++) {
      const da = (ref[i] ?? 0) - meanA
      const db = (target[i + lag] ?? 0) - meanB
      num += da * db
      varB += db * db
    }
    if (varB <= 1e-18) continue
    const corr = num / Math.sqrt(varA * varB)
    if (corr > bestCorr) {
      bestCorr = corr
      bestLag = lag
    }
  }
  return { lag: bestLag, corr: Math.max(0, Math.round(bestCorr * 1000) / 1000) }
}

export type LagFit = {
  interceptMs: number
  slopeMsPerSec: number
  slopeErrorMsPerSec: number
  scatterMs: number
  windows: number
}

export function fitLag(
  ref: Float32Array,
  target: Float32Array,
  maxLag: number,
): LagFit | null {
  const length = Math.min(ref.length, target.length)
  if (length < WINDOW_MS * MIN_WINDOWS_FOR_DRIFT) return null
  const step = Math.floor((length - WINDOW_MS) / Math.max(1, WINDOW_COUNT - 1))
  const points: { tSec: number; lagMs: number }[] = []
  for (let s = 0; s + WINDOW_MS <= length; s += Math.max(1, step)) {
    const hit = correlateSlice(ref, target, s, WINDOW_MS, maxLag)
    if (hit.corr >= MIN_WINDOW_CORR) {
      points.push({ tSec: (s + WINDOW_MS / 2) / ALIGN_SAMPLE_RATE, lagMs: hit.lag })
    }
  }
  if (points.length < MIN_WINDOWS_FOR_DRIFT) return null
  const n = points.length
  let sumT = 0
  let sumL = 0
  for (const p of points) {
    sumT += p.tSec
    sumL += p.lagMs
  }
  const meanT = sumT / n
  const meanL = sumL / n
  let sTT = 0
  let sTL = 0
  for (const p of points) {
    const dt = p.tSec - meanT
    sTT += dt * dt
    sTL += dt * (p.lagMs - meanL)
  }
  if (sTT <= 0) return null
  const slope = sTL / sTT
  const intercept = meanL - slope * meanT
  let sse = 0
  for (const p of points) {
    const err = p.lagMs - (intercept + slope * p.tSec)
    sse += err * err
  }
  const scatter = Math.sqrt(sse / Math.max(1, n - 2))
  const slopeError = scatter / Math.sqrt(sTT)
  return { interceptMs: intercept, slopeMsPerSec: slope, slopeErrorMsPerSec: slopeError, scatterMs: scatter, windows: n }
}

export function lagIntercept(ref: Float32Array, target: Float32Array, maxLagMs = MAX_LAG_MS): number | null {
  const fit = fitLag(ref, target, maxLagMs)
  return fit === null ? null : Math.round(fit.interceptMs * 10) / 10
}

export function correctedOffset(offsetMs: number, residualMs: number): number {
  return Math.round((offsetMs - residualMs) * 10) / 10
}

export function alignEnvelopes(ref: Float32Array, target: Float32Array, maxLagMs = MAX_LAG_MS): AlignResult {
  const length = Math.min(ref.length, target.length)
  const durationSec = Math.round((length / ALIGN_SAMPLE_RATE) * 10) / 10
  const refSilent = peakOf(ref) < SILENCE_PEAK
  const targetSilent = peakOf(target) < SILENCE_PEAK
  if (refSilent || targetSilent) {
    return {
      silent: refSilent && targetSilent ? "both" : refSilent ? "ref" : "target",
      offsetMs: null,
      driftPpm: null,
      correlation: null,
      durationSec,
    }
  }
  const global = correlateSlice(ref, target, 0, length, maxLagMs)
  const fit = fitLag(ref, target, maxLagMs)
  const intercept = fit ? fit.interceptMs : global.lag
  const growth = fit ? Math.abs(fit.slopeMsPerSec * (length / ALIGN_SAMPLE_RATE)) : 0
  const driftPpm = fit ? Math.round(fit.slopeMsPerSec * 1000) : 0
  const clear = fit !== null && Math.abs(fit.slopeMsPerSec) >= MIN_DRIFT_SIGMA * fit.slopeErrorMsPerSec
  const drift = fit && clear && growth > fit.scatterMs * 2 && driftPpm !== 0 ? driftPpm : null
  return {
    offsetMs: Math.round(-intercept * 10) / 10,
    driftPpm: drift,
    correlation: global.corr,
    durationSec,
  }
}
