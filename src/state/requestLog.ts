import { useSyncExternalStore } from 'react'
import type { HttpMethod } from '../api/types'

export interface LogEntry {
  id: number
  at: number
  method: HttpMethod
  path: string
  status: number
  ok: boolean
  durationMs: number
  requestBody?: unknown
  response: unknown
}

let entries: LogEntry[] = []
let seq = 0
const listeners = new Set<() => void>()
const MAX = 200

function emit() {
  for (const l of listeners) l()
}

export const requestLog = {
  push(entry: Omit<LogEntry, 'id'>) {
    entries = [{ ...entry, id: ++seq }, ...entries].slice(0, MAX)
    emit()
  },
  clear() {
    entries = []
    emit()
  },
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
  get() {
    return entries
  },
}

export function useRequestLog(): LogEntry[] {
  return useSyncExternalStore(requestLog.subscribe, requestLog.get)
}
