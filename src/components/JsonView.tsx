import { useState } from 'react'
import { copyToClipboard, pretty } from '../util/format'
import { Button, Collapsible } from './ui'

export function JsonView({ value, title = 'Raw JSON', defaultOpen = false, maxHeight = 420 }: { value: unknown; title?: string; defaultOpen?: boolean; maxHeight?: number }) {
  const [copied, setCopied] = useState(false)
  const text = pretty(value)
  const copy = async () => {
    if (await copyToClipboard(text)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    }
  }
  return (
    <Collapsible
      title={title}
      defaultOpen={defaultOpen}
      right={
        <Button variant="ghost" type="button" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      }
    >
      <pre className="json" style={{ maxHeight }}>
        {text}
      </pre>
    </Collapsible>
  )
}

export function InlineJson({ value, maxHeight = 320 }: { value: unknown; maxHeight?: number }) {
  return (
    <pre className="json" style={{ maxHeight }}>
      {pretty(value)}
    </pre>
  )
}
