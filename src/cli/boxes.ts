import { mkdir } from "node:fs/promises"
import { basename, join } from "node:path"
import { Exit, PreconditionError, UsageError, WrongForm } from "../core/errors"
import { archiveName } from "../core/export"
import { formatMessage, messageId, parseMessage } from "../core/message"
import { MessageHead } from "../core/types"
import { listBox, readBox, removeFromBox, writeToBox } from "../runtime/files"
import type { Box, MailEntry, VerbData } from "./contract"
import { outcome, type Ctx, type Outcome, type Verb } from "./ctx"
import { renderMailAcked, renderMailList, renderMailPut, renderMailShow, renderMailSource } from "./render"

async function resolveName(ctx: Ctx, directory: string, wanted: string | undefined): Promise<string> {
  if (!wanted) throw new WrongForm()
  const names = await listBox(ctx.root, directory)
  const hits = names.filter((name) => name === wanted || name.replace(/\.[^.]+$/, "") === wanted)
  if (hits.length !== 1 || !hits[0]) throw new PreconditionError(`${wanted}: ${hits.length} matches in ${directory}/`)
  return hits[0]
}

function tryParse(text: string, name: string): { head?: MessageHead; body?: string } {
  try {
    return parseMessage(text, name.replace(/\.md$/, ""))
  } catch {
    return {}
  }
}

async function list(ctx: Ctx, label: string, directory: string): Promise<Outcome> {
  const entries: MailEntry[] = []
  for (const name of await listBox(ctx.root, directory)) {
    if (!name.endsWith(".md")) {
      entries.push({ name, kind: "file" })
      continue
    }
    try {
      const message = parseMessage(await readBox(ctx.root, directory, name), name.replace(/\.md$/, ""))
      entries.push({ name, ...message.head })
    } catch {
      entries.push({ name, kind: "unreadable" })
    }
  }
  const data: VerbData["box list"] = { entries }
  return outcome(Exit.ok, data, renderMailList(label))
}

async function put(ctx: Ctx, directory: string): Promise<Outcome> {
  const one = (key: string) => ctx.args.values[key]?.[0]
  const to = one("to")
  const subject = one("subject")
  if (!to || !subject) throw new UsageError("outbox put needs --to and --subject")
  if (!/^[a-z0-9-]+$/.test(subject)) throw new UsageError("--subject must be a lowercase slug")
  const id = messageId(ctx.io.now(), subject)
  const head = MessageHead.parse({
    id,
    from: one("from") ?? ctx.io.hostname(),
    to,
    kind: one("kind") ?? "note",
    refs: ctx.args.values.ref ?? [],
  })
  const body = one("body") ?? (await ctx.io.stdin())
  await writeToBox(ctx.root, directory, `${id}.md`, formatMessage({ head, body }))
  return outcome(Exit.ok, { id, path: `${directory}/${id}.md` }, renderMailPut)
}

async function source(ctx: Ctx, directory: string, wanted: string | undefined): Promise<Outcome> {
  const sha = await ctx.env.run({ argv: ["git", "rev-parse", "--short", "HEAD"], cwd: ctx.root })
  if (sha.code !== 0) throw new PreconditionError("not a git checkout: " + sha.err.trim())
  const target = `${directory}/${archiveName(basename(ctx.root), sha.out.trim(), ctx.io.now(), wanted)}`
  const argv = ["git", "archive", "HEAD", "--format=zip", "-o", target]
  if (ctx.args.dryRun) {
    return outcome(Exit.ok, { dryRun: true, target, argv }, renderMailSource)
  }
  await mkdir(join(ctx.root, directory), { recursive: true })
  const result = await ctx.env.run({ argv, cwd: ctx.root })
  if (result.code !== 0) {
    return outcome(Exit.failed, { code: result.code, err: result.err.trim() }, renderMailSource)
  }
  const status = await ctx.env.run({ argv: ["git", "status", "--porcelain"], cwd: ctx.root })
  const uncommitted = status.code === 0 ? status.out.split("\n").filter((line) => line.trim() !== "").length : 0
  return outcome(Exit.ok, { target, uncommitted }, renderMailSource)
}

function boxVerb(name: Box, directory: string): Verb {
  const actions = name === "inbox" ? "list|show|ack" : "list|show|ack|put|source"
  return {
    name,
    usage: `${name} ${actions}${name === "outbox" ? " --to <id> --subject <slug> [--kind k] [--ref r] [--body text] | source [name]" : " [name]"}`,
    mutates: "repo",
    run: async (ctx) => {
      const [action, wanted] = ctx.args.positional
      if (action === "list") return list(ctx, name, directory)
      if (action === "put" && name === "outbox") return put(ctx, directory)
      if ((action === "source" || action === "sourcecode") && name === "outbox") return source(ctx, directory, wanted)
      if (action === "show") {
        const resolved = await resolveName(ctx, directory, wanted)
        const text = await readBox(ctx.root, directory, resolved)
        const parsed = tryParse(text, resolved)
        const data: VerbData["box show"] = { name: resolved, text, ...parsed }
        return outcome(Exit.ok, data, renderMailShow)
      }
      if (action === "ack") {
        const resolved = await resolveName(ctx, directory, wanted)
        await removeFromBox(ctx.root, directory, resolved)
        return outcome(Exit.ok, { acked: resolved, path: `${directory}/${resolved}` }, renderMailAcked)
      }
      throw new WrongForm()
    },
  }
}

export const boxVerbs: Verb[] = [boxVerb("inbox", "mail/inbox"), boxVerb("outbox", "mail/outbox")]