export type SpeechGap = { gapDb: number; frames: number }

export function speechGap(ref: Float32Array, target: Float32Array): SpeechGap {
  const n = Math.min(ref.length, target.length)
  if (n === 0) return { gapDb: 0, frames: 0 }
  const sorted = Array.from(ref.subarray(0, n)).sort((a, b) => a - b)
  const threshold = sorted[Math.floor(sorted.length * 0.9)] ?? 0
  let frames = 0
  let refPower = 0
  let targetPower = 0
  for (let i = 0; i < n; i++) {
    const value = ref[i] ?? 0
    if (value < threshold) continue
    frames += 1
    refPower += value * value
    const other = target[i] ?? 0
    targetPower += other * other
  }
  if (frames === 0) return { gapDb: 0, frames: 0 }
  const refDb = 10 * Math.log10(Math.max(refPower / frames, 1e-20))
  const targetDb = 10 * Math.log10(Math.max(targetPower / frames, 1e-20))
  return { gapDb: Number((refDb - targetDb).toFixed(1)), frames }
}
