export function floatsOf(bytes: Uint8Array): Float32Array {
  const count = Math.floor(bytes.byteLength / 4)
  const copy = new Uint8Array(count * 4)
  copy.set(bytes.subarray(0, count * 4))
  return new Float32Array(copy.buffer)
}
