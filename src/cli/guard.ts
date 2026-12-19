const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"])

function hostnameOf(host: string | null): string | undefined {
  if (host === null) return undefined
  try {
    return new URL(`http://${host}`).hostname
  } catch {
    return undefined
  }
}

export function trustedHost(request: Request, allowed: readonly string[]): boolean {
  const name = hostnameOf(request.headers.get("host"))
  return name !== undefined && (LOOPBACK.has(name) || allowed.includes(name))
}

export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin")
  if (origin === null) return true
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  return parsed.host === request.headers.get("host") || LOOPBACK.has(parsed.hostname)
}

export async function argvOf(request: Request): Promise<string[] | undefined> {
  const body: unknown = await request.json().catch(() => undefined)
  if (typeof body !== "object" || body === null) return undefined
  const argv = (body as { argv?: unknown }).argv
  if (!Array.isArray(argv) || argv.length === 0) return undefined
  return argv.every((word): word is string => typeof word === "string") ? argv : undefined
}
