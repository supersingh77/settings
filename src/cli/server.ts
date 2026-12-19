#!/usr/bin/env bun
import { join } from "node:path"
import { findRoot } from "../runtime/files"
import * as api from "./api"
import { argvOf, sameOrigin, trustedHost } from "./guard"

const PORT = Number(process.env.DEV_WEB_PORT ?? 4173)
const HOST = process.env.DEV_WEB_HOST ?? "127.0.0.1"
const ALLOWED = [HOST, ...(process.env.DEV_WEB_ALLOWED_HOSTS ?? "").split(",")].map((name) => name.trim()).filter((name) => name !== "")

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status })
}

async function runRoute(root: string, request: Request): Promise<Response> {
  const type = request.headers.get("content-type") ?? ""
  if (!type.includes("application/json") || !trustedHost(request, ALLOWED) || !sameOrigin(request)) {
    return json({ error: "forbidden" }, 403)
  }
  const argv = await argvOf(request)
  if (argv === undefined) return json({ error: "argv must be a non-empty string array" }, 400)
  return json(await api.runArgv(root, argv))
}

async function route(root: string, dist: string, request: Request): Promise<Response> {
  const path = new URL(request.url).pathname
  if (request.method === "POST" && path === "/api/run") return runRoute(root, request)
  if (request.method !== "GET") return json({ error: "method not allowed" }, 405)
  if (path === "/health") return json({ ok: true })
  if (path.startsWith("/api/")) return json({ error: "not found" }, 404)
  const asset = Bun.file(join(dist, path === "/" ? "index.html" : path))
  if (!path.includes("..") && (await asset.exists())) return new Response(asset)
  return new Response(Bun.file(join(dist, "index.html")))
}

const root = await findRoot(process.cwd())
const dist = join(root, "dist", "web")

Bun.serve({
  hostname: HOST,
  port: PORT,
  fetch: async (request) => {
    try {
      return await route(root, dist, request)
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : String(error) }, 500)
    }
  },
})

console.log(`dev web console on http://${HOST}:${PORT}`)
