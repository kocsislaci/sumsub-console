import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'

const PREFIX = 'sumsub-console:'

export function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (raw == null) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function saveStored(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function removeStored(key: string) {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    /* ignore */
  }
}

/** useState that persists to localStorage (JSON). `initial` may be a function. */
export function useLocalState<T>(key: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>, () => void] {
  const [state, setState] = useState<T>(() =>
    loadStored<T>(key, typeof initial === 'function' ? (initial as () => T)() : initial),
  )
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    saveStored(key, state)
  }, [key, state])
  const reset = useCallback(() => {
    removeStored(key)
    setState(typeof initial === 'function' ? (initial as () => T)() : initial)
  }, [key, initial])
  return [state, setState, reset]
}
