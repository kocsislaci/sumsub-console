/** Formats a Date as Sumsub's `yyyy-MM-dd HH:mm:ss+0000` (UTC). */
export function formatTxnDate(d: Date = new Date()): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}+0000`
}

/** Parses `yyyy-MM-dd HH:mm:ss+0000` (or ISO) into a Date, or null. */
export function parseTxnDate(s: string | undefined | null): Date | null {
  if (!s) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:([+-])(\d{2}):?(\d{2}))?/.exec(s)
  if (!m) {
    const d = new Date(s)
    return isNaN(d.getTime()) ? null : d
  }
  const [, y, mo, d, h, mi, se, sign, oh, om] = m
  let ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se)
  if (sign) {
    const off = (+oh * 60 + +om) * 60 * 1000
    ms += sign === '+' ? -off : off
  }
  return new Date(ms)
}

export function formatLocal(s: string | undefined | null): string {
  const d = parseTxnDate(s)
  return d ? d.toLocaleString() : s ?? ''
}

/** Date → value for <input type="datetime-local"> (local time, minute precision). */
export function toDatetimeLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function fromDatetimeLocal(v: string): Date | null {
  if (!v) return null
  const d = new Date(v)
  return isNaN(d.getTime()) ? null : d
}

const ALPHANUM = 'abcdefghijklmnopqrstuvwxyz0123456789'
export function randomId(len = 8): string {
  const arr = new Uint8Array(len)
  crypto.getRandomValues(arr)
  return Array.from(arr, (b) => ALPHANUM[b % ALPHANUM.length]).join('')
}

/** `tr-out-20261001-k3j9x2ab` style ids — alphanumeric plus dashes. */
export function generateTxnId(prefix: string): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${prefix}-${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${randomId(8)}`
}

export async function sha256(text: string): Promise<{ hex: string; base64: string }> {
  const bytes = new TextEncoder().encode(text)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hex = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
  let bin = ''
  for (const b of digest) bin += String.fromCharCode(b)
  return { hex, base64: btoa(bin) }
}

export function dashboardTxnUrl(id: string, clientId?: string, sandbox = true): string {
  const q = new URLSearchParams()
  if (clientId) q.set('clientId', clientId)
  if (sandbox) q.set('sbx', 'true')
  const qs = q.toString()
  return `https://cockpit.sumsub.com/checkus/kyt/txns/${encodeURIComponent(id)}${qs ? '?' + qs : ''}`
}

export function dashboardApplicantUrl(id: string, sandbox = true): string {
  return `https://cockpit.sumsub.com/checkus/applicant/${encodeURIComponent(id)}/basicInfo${sandbox ? '?sbx=true' : ''}`
}

/**
 * Recursively drops `undefined`, `null`, empty strings and empty objects so the
 * payload only contains what the user actually filled in.
 */
export function prune<T>(value: T): T {
  if (Array.isArray(value)) {
    const arr = value.map((v) => prune(v)).filter((v) => v !== undefined)
    return arr as unknown as T
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const pv = prune(v)
      if (pv === undefined || pv === null) continue
      if (typeof pv === 'string' && pv.trim() === '') continue
      if (typeof pv === 'object' && !Array.isArray(pv) && Object.keys(pv as object).length === 0) continue
      out[k] = pv
    }
    return out as T
  }
  return value
}

export function truncate(s: string | undefined | null, n = 18): string {
  if (!s) return ''
  return s.length <= n ? s : `${s.slice(0, Math.ceil(n / 2))}…${s.slice(-Math.floor(n / 2))}`
}

export function safeJsonParse<T = unknown>(text: string): { ok: true; value: T } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(text) as T }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

export function pretty(value: unknown): string {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
