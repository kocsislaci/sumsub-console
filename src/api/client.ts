import type { HttpMethod, SumsubErrorBody } from './types'
import { requestLog } from '../state/requestLog'

export interface ApiResult<T = unknown> {
  ok: boolean
  status: number
  data: T
  method: HttpMethod
  path: string
  durationMs: number
  requestBody?: unknown
  /** Response headers as the proxy returned them (content-type, x-correlation-id, x-sumsub-upstream-ms). */
  headers?: Record<string, string>
  /** Response body exactly as received, before JSON parsing. */
  rawText?: string
}

export class ApiError extends Error {
  readonly result: ApiResult<unknown>
  constructor(result: ApiResult<unknown>) {
    super(describeFailure(result))
    this.name = 'ApiError'
    this.result = result
  }
  get status() {
    return this.result.status
  }
}

export function describeFailure(result: ApiResult<unknown>): string {
  const d = result.data
  if (d && typeof d === 'object') {
    const e = d as SumsubErrorBody & { message?: string; error?: string }
    const text = e.description || e.message || e.error || e.errorName
    if (text) return `${result.status || 'ERR'}: ${text}`
  }
  if (typeof d === 'string' && d.trim()) return `${result.status || 'ERR'}: ${d.slice(0, 300)}`
  return result.status ? `HTTP ${result.status}` : 'Request failed'
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return String(err)
}

/** Sends a request through the signing proxy. Never throws on HTTP errors. */
export async function apiRaw<T = unknown>(method: HttpMethod, path: string, body?: unknown): Promise<ApiResult<T>> {
  if (!path.startsWith('/')) path = '/' + path
  const started = performance.now()
  const init: RequestInit = { method, headers: {} }
  if (body !== undefined && body !== null && method !== 'GET') {
    init.body = typeof body === 'string' ? body : JSON.stringify(body)
    ;(init.headers as Record<string, string>)['Content-Type'] = 'application/json'
  }

  let status = 0
  let data: unknown
  let ok = false
  let rawText: string | undefined
  const headers: Record<string, string> = {}
  try {
    const res = await fetch('/api/sumsub' + path, init)
    status = res.status
    ok = res.ok
    res.headers.forEach((v, k) => {
      headers[k] = v
    })
    const text = await res.text()
    rawText = text
    data = text
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        /* keep plain text */
      }
    } else {
      data = null
    }
  } catch (e) {
    data = { description: `Network error: ${(e as Error).message}` }
  }

  const result: ApiResult<T> = {
    ok,
    status,
    data: data as T,
    method,
    path,
    durationMs: Math.round(performance.now() - started),
    requestBody: body,
    headers,
    rawText,
  }
  requestLog.push({
    at: Date.now(),
    method,
    path,
    status,
    ok,
    durationMs: result.durationMs,
    requestBody: body,
    response: data,
  })
  return result
}

/** Same as apiRaw but throws ApiError for non-2xx so callers can use try/catch. */
export async function api<T = unknown>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
  const result = await apiRaw<T>(method, path, body)
  if (!result.ok) throw new ApiError(result)
  return result.data
}

export interface ProxyConfig {
  configured: boolean
  sandbox: boolean
  prodAllowed: boolean
  baseUrl: string
  tokenPreview: string | null
}

export async function fetchProxyConfig(): Promise<ProxyConfig> {
  const res = await fetch('/api/config')
  if (!res.ok) throw new Error(`/api/config → ${res.status}`)
  return (await res.json()) as ProxyConfig
}
