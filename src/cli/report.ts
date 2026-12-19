import { captureVerdict, levelsVerdict } from "../core/audio"
import type { Delta } from "../core/plan"
import { managedOnly, pending } from "../core/plan"
import type { Step } from "../core/types"
import type {
  AlignData,
  Capture,
  DshStart,
  DshStop,
  Drift,
  LevelsData,
  Maintenance,
  MediaCommandData,
  MicData,
  PlanData,
  Restore,
  ShellChanges,
  StepOutcome,
  Uad,
} from "./contract"

const LABEL = { add: "missing", remove: "extra", modify: "changed" } as const

const join = (lines: readonly string[]): string => lines.join("\n")

const db = (value: number | null): string => (value === null ? "n/a" : value.toFixed(1) + " dB")

const dbfs = (value: number | null): string => (value === null ? "n/a" : value.toFixed(1) + " dBFS")

export function deltaLines(deltas: readonly Delta[]): string[] {
  return deltas.flatMap((delta) => delta.changes.map((change) => `${delta.facet} ${LABEL[change.kind]} ${change.id}`))
}

export function stepLabel(step: Step): string {
  return `${step.id}: ${step.argv?.join(" ") ?? `recipe ${step.action ?? "install"} ${step.recipe ?? ""}`}`
}

export function stepOutcomeLine(entry: StepOutcome): string {
  if (entry.code === 0) return `${entry.id}: ok`
  const exitLabel = `exit ${entry.code}`
  const detail = entry.err !== "" && entry.err !== exitLabel ? `: ${entry.err}` : ""
  return `${entry.id}: failed (${exitLabel}${detail})`
}

export const renderDrift = (data: Drift): string => join(data.drifted ? deltaLines(data.deltas) : ["no drift"])

export function renderCapture(data: Capture): string {
  const verb = data.dryRun ? "would change" : "changed"
  return pending(data.deltas)
    ? join(deltaLines(data.deltas).map((line) => `${verb}: ${line}`))
    : "store already matches live"
}

export function renderRestore(data: Restore): string {
  if (data.dryRun) {
    const steps = data.plan.steps.map(stepLabel)
    return join([...(steps.length ? steps : ["nothing to do"]), ...data.manual])
  }
  const failed = data.results.find((entry) => entry.code !== 0)
  if (failed) return `step ${failed.step.id} failed: ${failed.err}`
  return data.converged ? join(["converged", ...data.manual]) : join(deltaLines(managedOnly(data.remaining)))
}

export function renderMaintenance(data: Maintenance): string {
  if (data.dryRun) {
    return data.steps.length ? join(data.steps.map((step) => `${step.id}: ${step.argv.join(" ")}`)) : "nothing to do"
  }
  const results = data.results ?? []
  if (results.some((entry) => entry.code !== 0)) return join(results.map(stepOutcomeLine))
  return results.length === 0 ? "nothing to do" : `ran ${results.length} tasks`
}

export const renderShell = (data: ShellChanges): string => (data.changes.length ? join(data.changes) : "0 changes")

export function renderUad(data: Uad): string {
  if (data.dryRun) return data.argv.join(" ")
  return data.code === 0 ? "launched UAD-NG" : (data.err ?? "")
}

export function renderDshStart(data: DshStart): string {
  if (data.dryRun) return (data.argv ?? []).join(" ")
  const hint = data.url.includes("token=") ? "" : ` (tokenized URL is in ${data.log ?? "the startup log"})`
  if (data.running) return `${data.pid ? `already running (PID ${data.pid}) at ${data.url}` : `already running at ${data.url}`}${hint}`
  return `started DeepSeek Harness (PID ${data.pid}) at ${data.url}${hint}`
}

export function renderDshStop(data: DshStop): string {
  if (data.dryRun) return data.running ? `would stop PID ${data.running}` : "would stop dsh"
  return data.stopped ? "stopped DeepSeek Harness" : "DeepSeek Harness was not running"
}

export function renderMediaCommand(data: MediaCommandData): string {
  const argv = (data.argv ?? []).join(" ")
  if (data.dryRun) {
    return [data.argv, data.argvSecond]
      .filter((value): value is string[] => value !== undefined)
      .map((value) => value.join(" "))
      .join("\n")
  }
  if (data.code !== undefined) return data.err || `ffmpeg failed: ${argv}`
  const offset = data.offsetMs === undefined ? "" : ` (video-to-audio offset ${data.offsetMs} ms)`
  return `wrote ${data.output ?? ""}${offset}`
}

export function renderMic(data: MicData): string {
  if (data.dryRun) return join((data.argvs ?? []).map((argv) => argv.join(" ")))
  const readings = (data.readings ?? []).map((entry) => {
    const verdict = entry.code === 0 ? captureVerdict(entry.mean, entry.peak) : "FAILED to open"
    return `${entry.device}  mean ${db(entry.mean)}  peak ${db(entry.peak)}  ${verdict}`
  })
  return join([`measuring ${data.devices.length} microphone(s) for ${data.seconds}s`, ...readings])
}

export function renderLevels(data: LevelsData): string {
  if (data.dryRun) return join((data.argvs ?? []).map((argv) => argv.join(" ")))
  return join(
    (data.rows ?? []).map((row) => {
      const bands = [row.bodyDb, row.midDb, row.highDb].map(db).join("/")
      const verdict = row.problem ? `FAILED: ${row.problem}` : levelsVerdict(row)
      return `${row.file}  snr=${db(row.snrDb)}  noise=${db(row.noiseDb)}  voice=${db(row.voiceDb)}  peak=${db(row.peakDb)}  lufs=${row.lufs ?? "n/a"}  lra=${row.lra ?? "n/a"}  tp=${dbfs(row.truePeak)}  bands=${bands}  ${verdict}`
    }),
  )
}

export function renderAlign(data: AlignData): string {
  if (data.dryRun) return join((data.argvs ?? []).map((argv) => argv.join(" ")))
  if (data.silent) return `${data.file}  track ${data.refTrack} vs ${data.targetTrack}  silent (${data.silent})`
  const drift = data.driftPpm === null || data.driftPpm === undefined ? "" : `  --drift ${data.targetTrack}=${data.driftPpm}`
  const residual = data.residualMs === null || data.residualMs === undefined ? "" : `  residual=${data.residualMs}ms`
  return `${data.file}  --offset ${data.targetTrack}=${data.offsetMs ?? "n/a"}${drift}  corr=${data.correlation ?? "n/a"}${residual}  (${data.durationSec ?? 0}s)`
}

export function renderPlan(data: PlanData): string {
  if (data.dryRun) return join((data.argvs ?? []).map((argv) => argv.join(" ")))
  const rows = (data.tracks ?? []).map((t) => {
    const name = t.title ? `${t.stream} (${t.title})` : String(t.stream)
    const gain = t.gainDb === null ? "skip" : `${t.gainDb >= 0 ? "+" : ""}${t.gainDb} dB`
    const tp = dbfs(t.truePeak)
    return `track ${name}  [${t.role}]  lufs=${t.lufs ?? "n/a"}  tp=${tp}  -> ${gain}`
  })
  const measured = data.predictedLufs === null || data.predictedLufs === undefined ? "" : `mix measures ${data.predictedLufs} LUFS`
  return join([...rows, measured, data.command ?? ""])
}
