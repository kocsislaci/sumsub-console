import { useState } from 'react'
import { requestLog, useRequestLog, type LogEntry } from '../state/requestLog'
import { copyToClipboard, pretty } from '../util/format'
import { Badge, Button } from './ui'

export function RequestLogPanel({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const entries = useRequestLog()
  const [expanded, setExpanded] = useState<number | null>(null)
  const last = entries[0]

  return (
    <div className={`log-panel ${open ? 'open' : ''}`}>
      <div className="log-bar">
        <button type="button" className="log-toggle" onClick={onToggle} aria-expanded={open}>
          {open ? '▾' : '▴'} Request log <Badge tone="neutral">{entries.length}</Badge>
        </button>
        {last && !open && (
          <span className="log-last">
            <Badge tone={last.ok ? 'ok' : 'bad'}>{last.status || 'ERR'}</Badge> <span className="mono small">{last.method} {last.path}</span> <span className="muted small">{last.durationMs} ms</span>
          </span>
        )}
        {open && (
          <Button type="button" variant="ghost" onClick={() => requestLog.clear()}>
            Clear
          </Button>
        )}
      </div>
      {open && (
        <div className="log-body">
          {entries.length === 0 && <p className="muted">No requests yet. Every call made through the proxy shows up here with its request body and response.</p>}
          {entries.map((e) => (
            <LogRow key={e.id} e={e} expanded={expanded === e.id} onToggle={() => setExpanded(expanded === e.id ? null : e.id)} />
          ))}
        </div>
      )}
    </div>
  )
}

function LogRow({ e, expanded, onToggle }: { e: LogEntry; expanded: boolean; onToggle: () => void }) {
  return (
    <div className={`log-row ${expanded ? 'expanded' : ''}`}>
      <button type="button" className="log-row-head" onClick={onToggle}>
        <span className="muted small">{new Date(e.at).toLocaleTimeString()}</span>
        <Badge tone={e.ok ? 'ok' : e.status === 0 ? 'bad' : e.status >= 500 ? 'bad' : 'warn'}>{e.status || 'ERR'}</Badge>
        <span className="mono small method">{e.method}</span>
        <span className="mono small path">{e.path}</span>
        <span className="muted small">{e.durationMs} ms</span>
      </button>
      {expanded && (
        <div className="log-row-body">
          <div className="log-col">
            <div className="row space">
              <strong>Request</strong>
              <Button type="button" variant="ghost" onClick={() => copyToClipboard(`${e.method} ${e.path}\n${e.requestBody !== undefined ? pretty(e.requestBody) : ''}`)}>
                copy
              </Button>
            </div>
            <pre className="json">{`${e.method} ${e.path}${e.requestBody !== undefined ? `\n\n${pretty(e.requestBody)}` : '\n\n(no body)'}`}</pre>
          </div>
          <div className="log-col">
            <div className="row space">
              <strong>Response</strong>
              <Button type="button" variant="ghost" onClick={() => copyToClipboard(pretty(e.response))}>
                copy
              </Button>
            </div>
            <pre className="json">{pretty(e.response)}</pre>
          </div>
        </div>
      )}
    </div>
  )
}
