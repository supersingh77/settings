import { Check, Copy, Play } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { api, type ApiResult, type Describe } from "../api"
import { Card, Heading, Pre, Segmented, Th, ghostButton, primaryButton } from "./ui"

const presets: { label: string; argv: string[] }[] = [
  { label: "describe --json", argv: ["describe", "--json"] },
  { label: "check", argv: ["check"] },
  { label: "drift", argv: ["drift"] },
  { label: "media mic", argv: ["media", "mic", "--seconds", "3"] },
  { label: "inbox list", argv: ["inbox", "list"] },
  { label: "outbox list", argv: ["outbox", "list"] },
  { label: "update --dry-run", argv: ["update", "--dry-run"] },
  { label: "cleanup --dry-run", argv: ["cleanup", "--dry-run"] },
  { label: "dsh --dry-run", argv: ["dsh", "--dry-run"] },
]

export function tokenize(line: string): string[] {
  return [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? "")
}

function exitColor(code: number): string {
  if (code === 0) return "text-[#86EFAC]"
  if (code === 1) return "text-[#FBBF24]"
  return "text-[#FCA5A5]"
}

export function ConsoleView({ describe, initial }: { describe: Describe; initial?: string[] }) {
  const [line, setLine] = useState(initial ? initial.join(" ") : "describe --json")
  const [result, setResult] = useState<ApiResult | undefined>()
  const [mode, setMode] = useState<"text" | "json">("text")
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [history, setHistory] = useState<string[]>([])
  const [histAt, setHistAt] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const lastInitial = useRef<string | undefined>(undefined)

  async function execute(argv: string[]) {
    if (argv.length === 0) return
    const cmd = argv.join(" ")
    setBusy(true)
    setLine(cmd)
    setHistory((prev) => (prev[0] === cmd ? prev : [cmd, ...prev.slice(0, 19)]))
    setHistAt(-1)
    setResult(await api.run(argv))
    setBusy(false)
  }

  useEffect(() => {
    const key = initial?.join(" ")
    if (initial && key !== lastInitial.current) {
      lastInitial.current = key
      void execute(initial)
    }
  }, [initial])

  const text = result ? [result.out, result.err].filter((part) => part !== "").join("\n") || "(no output)" : ""
  const json = result
    ? JSON.stringify(result.data ?? tryParse(result.out), null, 2) ?? "(no JSON output; add --json)"
    : ""

  return (
    <div>
      <Heading title="CLI Console">Runs the same <span className="font-mono">dev</span> verbs agents use. Host-changing verbs only run with --dry-run.</Heading>
      <Card className="p-4 mb-6">
        <form
          className="flex gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void execute(tokenize(line))
          }}
        >
          <div className="flex-1 flex items-center bg-[#0B0D10] border border-[#232834] rounded-md focus-within:border-[#2563EB]">
            <span className="pl-3 pr-2 font-mono text-sm text-[#94A3B8] select-none">dev</span>
            <input
              ref={inputRef}
              aria-label="dev command"
              className="flex-1 bg-transparent py-1.5 pr-3 font-mono text-sm text-[#F1F5F9] outline-none focus-visible:outline-none"
              value={line}
              spellCheck={false}
              onChange={(event) => {
                setLine(event.target.value)
                setHistAt(-1)
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowUp" && history.length > 0) {
                  event.preventDefault()
                  const next = Math.min(histAt + 1, history.length - 1)
                  setHistAt(next)
                  setLine(history[next] ?? line)
                } else if (event.key === "ArrowDown" && histAt >= 0) {
                  event.preventDefault()
                  const next = histAt - 1
                  setHistAt(next)
                  setLine(next < 0 ? "" : (history[next] ?? ""))
                }
              }}
            />
          </div>
          <button type="submit" disabled={busy} className={`${primaryButton} flex items-center gap-1.5`}>
            <Play className="w-3.5 h-3.5" /> Run Command
          </button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {presets.map((preset) => (
            <button
              key={preset.label}
              onClick={() => void execute(preset.argv)}
              className="px-2.5 py-1 text-xs font-mono text-[#CBD5E1] bg-[#0E1116] border border-[#232834] rounded hover:bg-[#1A1E26]"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </Card>

      {result ? (
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <div className={`text-sm font-medium font-mono ${exitColor(result.code)}`}>
              Exit {result.code} · {describe.exit[String(result.code)] ?? "unknown"}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`${ghostButton} flex items-center gap-1`}
                onClick={() => {
                  const write = navigator.clipboard?.writeText(mode === "text" ? text : json)
                  if (!write) return
                  void write.then(
                    () => {
                      setCopied(true)
                      setTimeout(() => setCopied(false), 1500)
                    },
                    () => setCopied(false),
                  )
                }}
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#86EFAC]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <Segmented
                label="Output format"
                value={mode}
                onChange={setMode}
                options={[
                  { id: "text", label: "Text" },
                  { id: "json", label: "JSON" },
                ]}
              />
            </div>
          </div>
          <Pre className="max-h-[420px]">{mode === "text" ? text : json}</Pre>
        </div>
      ) : null}

      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b border-[#232834] text-sm font-semibold text-[#F1F5F9]">Commands</div>
        <table className="w-full text-left">
          <thead className="border-b border-[#232834]">
            <tr>
              <Th>Verb</Th>
              <Th>Usage</Th>
              <Th>Mutates</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D222C]">
            {describe.verbs.map((verb) => (
              <tr
                key={verb.name}
                className="hover:bg-[#171B23] cursor-pointer transition-colors"
                onClick={() => {
                  setLine(verb.name + (verb.mutates === "host" ? " --dry-run" : " "))
                  inputRef.current?.focus()
                }}
              >
                <td className="py-2.5 px-4 font-mono text-xs text-[#F1F5F9] whitespace-nowrap align-top">{verb.name}</td>
                <td className="py-2.5 px-4 font-mono text-xs text-[#94A3B8] break-words">{verb.usage}</td>
                <td className={`py-2.5 px-4 text-xs align-top ${verb.mutates === "host" ? "text-[#FBBF24]" : "text-[#CBD5E1]"}`}>{verb.mutates}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
