import { useEffect, useRef, useState } from 'react'
import { listVasps } from '../api/sumsub'
import type { Vasp } from '../api/types'
import { errorMessage } from '../api/client'
import { Combobox } from './Combobox'
import { Badge, Checkbox } from './ui'

export interface VaspRef {
  id: string
  name: string
}

export function supportsAnyProtocol(v: Vasp): boolean {
  return Boolean(v.supportsSnsProtocol || v.supportsGtrProtocol || v.supportsCodeProtocol || v.supportsSygnaProtocol)
}

export function protocolBadges(v: Vasp) {
  const list: Array<[string, boolean | undefined]> = [
    ['SNS', v.supportsSnsProtocol],
    ['GTR', v.supportsGtrProtocol],
    ['CODE', v.supportsCodeProtocol],
    ['Sygna', v.supportsSygnaProtocol],
  ]
  const on = list.filter(([, on]) => on)
  if (on.length === 0)
    return [
      <Badge key="none" tone="warn" title="No Travel Rule protocol — exchanges end at counterpartyVaspNotReachable">
        no TR protocol
      </Badge>,
    ]
  return on.map(([n]) => (
    <Badge key={n} tone="info">
      {n}
    </Badge>
  ))
}

/** Search-as-you-type over GET /resources/vasps/-?q=… — the recommended way to pick a counterparty VASP. */
export function VaspPicker({ value, onChange, placeholder = 'Search VASP directory by name…' }: { value: VaspRef | null; onChange: (v: VaspRef | null) => void; placeholder?: string }) {
  const [items, setItems] = useState<Vasp[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [includeChildren, setIncludeChildren] = useState(false)
  const [query, setQuery] = useState('')
  const timer = useRef<number | null>(null)
  const seq = useRef(0)

  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current)
    const mySeq = ++seq.current
    timer.current = window.setTimeout(async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await listVasps({ q: query, limit: 25, topLevelOnly: !includeChildren, countTotalItems: false })
        if (mySeq === seq.current) setItems(res.list?.items ?? [])
      } catch (e) {
        if (mySeq === seq.current) setError(errorMessage(e))
      } finally {
        if (mySeq === seq.current) setLoading(false)
      }
    }, 300)
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [query, includeChildren])

  return (
    <div className="vasp-picker">
      <Combobox<Vasp>
        items={items}
        value={value ? ({ id: value.id, name: value.name } as Vasp) : null}
        onChange={(v) => onChange(v ? { id: v.id, name: v.name ?? v.id } : null)}
        getKey={(v) => v.id}
        getLabel={(v) => `${v.name ?? v.id}`}
        renderItem={(v) => (
          <span className="vasp-row">
            <strong>{v.name ?? v.id}</strong>
            {v.testOnly && <Badge tone="warn">test</Badge>}
            {v.parentVaspId && <Badge tone="neutral">child</Badge>}
            {protocolBadges(v)}
            <span className="muted mono tiny">{v.id}</span>
          </span>
        )}
        onQueryChange={setQuery}
        loading={loading}
        placeholder={placeholder}
        emptyText={error ? `Directory error — ${error}` : 'No VASP matches'}
      />
      {!value && (
        <Checkbox label="Include child entities of umbrella VASPs" checked={includeChildren} onChange={setIncludeChildren} hint="Sumsub resolves a group to the right entity on its own" />
      )}
    </div>
  )
}
