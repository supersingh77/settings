import { useState } from "react"
import { api } from "../api"
import { verbs } from "../verbs"
import { Card, inputClass, primaryButton } from "./ui"

export function Compose({ devices, onDone }: { devices: string[]; onDone: () => void }) {
  const [to, setTo] = useState(devices[0] ?? "")
  const [subject, setSubject] = useState("")
  const [kind, setKind] = useState("note")
  const [body, setBody] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  async function send() {
    setBusy(true)
    const res = await api.run(verbs.mail.put(to, subject, kind, body)).finally(() => setBusy(false))
    if (res.code === 0) {
      setSubject("")
      setBody("")
      setError("")
      onDone()
    } else {
      setError(res.err || res.out)
    }
  }

  return (
    <Card className="p-4 mb-6 space-y-3">
      <div className="text-sm font-semibold">New Message</div>
      <div className="grid gap-3 sm:grid-cols-3">
        <input
          aria-label="To"
          className={`${inputClass} font-mono`}
          list="mail-targets"
          placeholder="to"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <datalist id="mail-targets">
          {devices.map((id) => (
            <option key={id} value={id} />
          ))}
        </datalist>
        <input
          aria-label="Subject slug"
          className={`${inputClass} font-mono`}
          placeholder="subject-slug"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
        <select aria-label="Kind" className={`${inputClass} font-mono`} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="note">note</option>
          <option value="request">request</option>
          <option value="result">result</option>
        </select>
      </div>
      <textarea
        aria-label="Message body"
        className={`${inputClass} w-full h-24 font-mono text-xs`}
        placeholder="Message body"
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      {error ? (
        <div role="alert" className="text-xs font-mono text-[#FCA5A5] whitespace-pre-wrap">
          {error}
        </div>
      ) : null}
      <button className={primaryButton} disabled={busy || to === "" || subject === "" || body === ""} onClick={send}>
        Send to Outbox
      </button>
    </Card>
  )
}
