import { useEffect, useState } from 'react'
import { apiRaw, type ApiResult } from '../api/client'
import type { HttpMethod } from '../api/types'
import { InlineJson } from '../components/JsonView'
import { Alert, Badge, Button, Card, Field, Grid, Mono, Select, TextArea, TextInput } from '../components/ui'
import { useNav } from '../state/AppContext'
import { useLocalState } from '../util/storage'

const METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].map((m) => ({ value: m, label: m }))

const PRESETS: Array<{ label: string; method: HttpMethod; path: string; body?: string }> = [
  { label: 'Fiat currencies', method: 'GET', path: '/resources/kyt/currency?type=fiat' },
  { label: 'Top-level VASPs (first 20)', method: 'GET', path: '/resources/vasps/-;hidden=false,$null;parentVaspId=$null?limit=20&offset=0&order=name&countTotalItems=true' },
  { label: 'Applicant by externalUserId', method: 'GET', path: '/resources/applicants/-;externalUserId=REPLACE/one' },
  { label: 'Applicant levels', method: 'GET', path: '/resources/applicants/-/levels' },
  { label: 'Recent TR transactions', method: 'GET', path: '/resources/kyt/txns/query/-;data.type=travelRule?order=-createdAt&limit=20' },
  { label: 'Transaction by id', method: 'GET', path: '/resources/kyt/txns/REPLACE/one' },
  { label: 'WAB record', method: 'GET', path: '/resources/api/tr/walletAddress?value=REPLACE' },
  { label: 'Wallet attribution', method: 'POST', path: '/resources/api/wallet-attribution', body: '{\n  "walletAddress": "REPLACE",\n  "cryptoChain": "ETH",\n  "currencyCode": "USDT"\n}' },
  { label: 'TR SDK init (unhosted wallet proof)', method: 'POST', path: '/resources/tr/sdk/init', body: '{\n  "userId": "REPLACE_externalUserId",\n  "ttlInSecs": 1800,\n  "txnInfo": {\n    "txnId": "REPLACE_your_ref",\n    "amount": 0.01,\n    "currencyCode": "BTC",\n    "direction": "out",\n    "counterpartyWalletAddress": "REPLACE",\n    "applicantWalletAddress": "REPLACE"\n  }\n}' },
  { label: 'Applicant actions (unhosted wallet checks)', method: 'GET', path: '/resources/applicantActions/-;applicantId=REPLACE' },
  { label: 'Webhooks (sandbox)', method: 'GET', path: '/resources/api/clientWebhooks' },
]

export function RawApi() {
  const nav = useNav()
  const [method, setMethod] = useLocalState<HttpMethod>('raw:method', 'GET')
  const [path, setPath] = useLocalState('raw:path', '/resources/kyt/currency?type=fiat')
  const [body, setBody] = useLocalState('raw:body', '')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ApiResult | null>(null)
  const [bodyError, setBodyError] = useState<string | null>(null)

  useEffect(() => {
    const p = nav.consumePrefill()
    if (p?.path) setPath(p.path)
    if (p?.method) setMethod(p.method as HttpMethod)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const send = async () => {
    setBodyError(null)
    let parsed: unknown = undefined
    if (method !== 'GET' && body.trim()) {
      try {
        parsed = JSON.parse(body)
      } catch (e) {
        setBodyError(`Body is not valid JSON: ${(e as Error).message}`)
        return
      }
    }
    setBusy(true)
    try {
      setResult(await apiRaw(method, path.trim(), parsed))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <Card title="Raw API" subtitle="Any path under api.sumsub.com, signed by the proxy. Paths with matrix params (;key=value) and $null are passed through as typed — the signature covers the exact path + query.">
        <div className="row wrap">
          {PRESETS.map((p) => (
            <Button
              key={p.label}
              type="button"
              variant="ghost"
              onClick={() => {
                setMethod(p.method)
                setPath(p.path)
                setBody(p.body ?? '')
              }}
            >
              {p.label}
            </Button>
          ))}
        </div>
        <Grid cols={4}>
          <Field label="Method">
            <Select options={METHODS} value={method} onChange={(e) => setMethod(e.target.value as HttpMethod)} />
          </Field>
          <div style={{ gridColumn: 'span 3' }}>
            <Field label="Path + query" required hint="Starts with /resources/…">
              <TextInput mono value={path} onChange={(e) => setPath(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && path && send()} />
            </Field>
          </div>
        </Grid>
        {method !== 'GET' && (
          <Field label="JSON body" hint="Leave empty for endpoints that take none (e.g. ownership/confirmed)">
            <TextArea mono rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
        )}
        {bodyError && <Alert kind="bad">{bodyError}</Alert>}
        <div className="row">
          <Button type="button" variant="primary" loading={busy} disabled={!path.trim()} onClick={send}>
            Send
          </Button>
          {result && (
            <span className="row">
              <Badge tone={result.ok ? 'ok' : 'bad'}>HTTP {result.status || 'ERR'}</Badge>
              <span className="muted">{result.durationMs} ms</span>
              <Mono>
                {result.method} {result.path}
              </Mono>
            </span>
          )}
        </div>
        {result && <InlineJson value={result.data} maxHeight={600} />}
      </Card>
    </div>
  )
}
