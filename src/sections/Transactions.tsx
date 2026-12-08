import { useEffect, useState } from 'react'
import { errorMessage } from '../api/client'
import { getTxn, getTxnByExternalTxnId, queryTxns, txnQueryPath, type TxnQueryCriterion } from '../api/sumsub'
import type { KytTxn } from '../api/types'
import { TxnResult } from '../components/TxnResult'
import { Alert, Badge, Button, Card, Field, Grid, Mono, Select, TextInput } from '../components/ui'
import { QUERY_OPERATORS, REVIEW_ANSWER_TONE, TXN_QUERY_FIELDS, trStatusMeta } from '../data/enums'
import { forgetTxn, loadRecentTxns, useNav, type RecentTxn } from '../state/AppContext'
import { formatLocal, randomId, truncate } from '../util/format'
import { useLocalState } from '../util/storage'

interface CriterionRow extends TxnQueryCriterion {
  id: string
}

const PRESETS: Array<{ label: string; criteria: Omit<CriterionRow, 'id'>[] }> = [
  { label: 'Recent Travel Rule txns', criteria: [{ field: 'data.type', op: '', value: 'travelRule' }] },
  { label: 'TR · incoming (direction=in)', criteria: [{ field: 'data.type', op: '', value: 'travelRule' }, { field: 'data.info.direction', op: '', value: 'in' }] },
  { label: 'TR · outgoing (direction=out)', criteria: [{ field: 'data.type', op: '', value: 'travelRule' }, { field: 'data.info.direction', op: '', value: 'out' }] },
  { label: 'Finance (KYT) txns', criteria: [{ field: 'data.type', op: '', value: 'finance' }] },
]

export function Transactions() {
  const nav = useNav()
  const [lookupId, setLookupId] = useLocalState('txns:lookupId', '')
  const [lookupExt, setLookupExt] = useLocalState('txns:lookupExt', '')
  const [criteria, setCriteria] = useLocalState<CriterionRow[]>('txns:criteria', () => PRESETS[0].criteria.map((c) => ({ ...c, id: randomId(5) })))
  const [order, setOrder] = useLocalState('txns:order', '-createdAt')
  const [limit, setLimit] = useLocalState('txns:limit', 50)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<KytTxn[] | null>(null)
  const [total, setTotal] = useState<number | null>(null)
  const [current, setCurrent] = useState<KytTxn | null>(null)
  const [recent, setRecent] = useState<RecentTxn[]>(() => loadRecentTxns())

  const open = async (id: string) => {
    setBusy('open')
    setError(null)
    try {
      const t = await getTxn(id)
      setCurrent(t)
      setLookupId(id)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  useEffect(() => {
    const p = nav.consumePrefill()
    if (p?.txnId) void open(p.txnId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // keep the "recent" list in sync when TxnResult actions update storage
    setRecent(loadRecentTxns())
  }, [current])

  const lookupByExt = async () => {
    setBusy('ext')
    setError(null)
    try {
      const t = await getTxnByExternalTxnId(lookupExt.trim())
      setCurrent(t)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const runQuery = async () => {
    setBusy('query')
    setError(null)
    try {
      const res = await queryTxns(criteria, order, limit)
      setItems(res.list?.items ?? [])
      setTotal(res.list?.totalItems ?? null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const path = txnQueryPath(criteria, order, limit)

  return (
    <div className="stack">
      {current && (
        <Card title={`Transaction ${current.id}`} subtitle={current.data?.txnId ? `your txnId ${current.data.txnId}` : undefined} actions={<Button type="button" variant="ghost" onClick={() => setCurrent(null)}>Close</Button>}>
          <TxnResult txn={current} onChange={setCurrent} flow="lookup" />
        </Card>
      )}

      <Card title="Look up one transaction">
        {error && <Alert kind="bad">{error}</Alert>}
        <Grid cols={2}>
          <Field label="By Sumsub id (kytTxnId)" hint="GET /resources/kyt/txns/{id}/one — the id webhooks carry as kytTxnId">
            <div className="row">
              <TextInput mono value={lookupId} onChange={(e) => setLookupId(e.target.value.trim())} onKeyDown={(e) => e.key === 'Enter' && lookupId && open(lookupId)} />
              <Button type="button" variant="primary" disabled={!lookupId} loading={busy === 'open'} onClick={() => open(lookupId)}>
                Open
              </Button>
            </div>
          </Field>
          <Field label="By your txnId (data.txnId)" hint="GET /resources/kyt/txns/-;data.txnId={txnId}/one — webhooks carry it as kytDataTxnId">
            <div className="row">
              <TextInput mono value={lookupExt} onChange={(e) => setLookupExt(e.target.value.trim())} onKeyDown={(e) => e.key === 'Enter' && lookupExt && lookupByExt()} />
              <Button type="button" variant="primary" disabled={!lookupExt} loading={busy === 'ext'} onClick={lookupByExt}>
                Open
              </Button>
            </div>
          </Field>
        </Grid>
      </Card>

      <Card
        title="Query transactions"
        subtitle={
          <span>
            GET <Mono>{path}</Mono>
          </span>
        }
      >
        <div className="row wrap">
          {PRESETS.map((p) => (
            <Button key={p.label} type="button" variant="ghost" onClick={() => setCriteria(p.criteria.map((c) => ({ ...c, id: randomId(5) })))}>
              {p.label}
            </Button>
          ))}
        </div>
        <table className="table compact">
          <thead>
            <tr>
              <th>field</th>
              <th>op</th>
              <th>value</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {criteria.map((c) => (
              <tr key={c.id}>
                <td>
                  <Select options={TXN_QUERY_FIELDS} value={c.field} onChange={(e) => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, field: e.target.value } : x)))} />
                </td>
                <td>
                  <Select options={QUERY_OPERATORS} value={c.op} onChange={(e) => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, op: e.target.value as CriterionRow['op'] } : x)))} />
                </td>
                <td>
                  <TextInput mono value={c.value} onChange={(e) => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, value: e.target.value } : x)))} placeholder={c.field === 'data.txnDate' ? 'yyyy-MM-dd HH:mm:ss' : c.field === 'data.info.direction' ? 'in | out' : ''} />
                </td>
                <td>
                  <Button type="button" variant="ghost" onClick={() => setCriteria(criteria.filter((x) => x.id !== c.id))} aria-label="Remove">
                    ×
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row wrap">
          <Button type="button" onClick={() => setCriteria([...criteria, { id: randomId(5), field: 'data.info.currencyCode', op: '', value: '' }])}>
            + Criterion
          </Button>
          <Field label="order" inline>
            <Select
              options={[
                { value: '-createdAt', label: '-createdAt (newest first)' },
                { value: 'createdAt', label: 'createdAt' },
                { value: '-data.txnDate', label: '-data.txnDate' },
                { value: 'data.txnDate', label: 'data.txnDate' },
              ]}
              value={order}
              onChange={(e) => setOrder(e.target.value)}
            />
          </Field>
          <Field label="limit (≤100)" inline>
            <TextInput type="number" min={1} max={100} value={limit} onChange={(e) => setLimit(Math.min(100, Math.max(1, Number(e.target.value) || 1)))} style={{ width: 90 }} />
          </Field>
          <Button type="button" variant="primary" loading={busy === 'query'} disabled={criteria.filter((c) => c.value.trim()).length === 0} onClick={runQuery}>
            Run query
          </Button>
        </div>
        <p className="hint">Criteria are matrix params on the path. An empty criteria set is rejected; unknown fields return “not allowed in query criteria”. Dates: <Mono>yyyy-MM-dd HH:mm:ss</Mono>.</p>

        {items && (
          <>
            <p className="muted">
              {items.length} shown{total != null ? ` of ${total}` : ''}
            </p>
            <TxnTable items={items} onOpen={(id) => void open(id)} />
          </>
        )}
      </Card>

      <Card
        title="Created or opened from this console"
        subtitle="Stored locally in your browser so you can find your test exchanges again."
        actions={
          <Button type="button" variant="ghost" onClick={() => setRecent(loadRecentTxns())}>
            Refresh
          </Button>
        }
      >
        {recent.length === 0 ? (
          <p className="muted">Nothing yet. Exchanges you create in Withdrawal / Deposit show up here.</p>
        ) : (
          <table className="table compact clickable">
            <thead>
              <tr>
                <th>when</th>
                <th>Sumsub id</th>
                <th>your txnId</th>
                <th>flow</th>
                <th>amount</th>
                <th>TR status (last seen)</th>
                <th>review</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id} onClick={() => void open(r.id)}>
                  <td className="muted">{new Date(r.at).toLocaleString()}</td>
                  <td className="mono">{r.id}</td>
                  <td className="mono">{r.txnId}</td>
                  <td>{r.flow}{r.direction ? ` (${r.direction})` : ''}</td>
                  <td>{r.amount != null ? `${r.amount} ${r.currencyCode ?? ''}` : ''}</td>
                  <td>{r.trStatus ? <Badge tone={trStatusMeta(r.trStatus).tone}>{r.trStatus}</Badge> : <span className="muted">—</span>}</td>
                  <td>{r.reviewAnswer ? <Badge tone={REVIEW_ANSWER_TONE[r.reviewAnswer] ?? 'neutral'}>{r.reviewAnswer}</Badge> : <span className="muted">—</span>}</td>
                  <td>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation()
                        forgetTxn(r.id)
                        setRecent(loadRecentTxns())
                      }}
                      aria-label="Forget"
                    >
                      ×
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}

function TxnTable({ items, onOpen }: { items: KytTxn[]; onOpen: (id: string) => void }) {
  if (items.length === 0) return <p className="muted">No transactions match these criteria.</p>
  return (
    <table className="table compact clickable">
      <thead>
        <tr>
          <th>created</th>
          <th>Sumsub id</th>
          <th>your txnId</th>
          <th>type / dir</th>
          <th>amount</th>
          <th>applicant</th>
          <th>counterparty wallet</th>
          <th>TR status</th>
          <th>review</th>
        </tr>
      </thead>
      <tbody>
        {items.map((t) => {
          const tr = trStatusMeta(t.travelRuleInfo?.status)
          const ans = t.review?.reviewResult?.reviewAnswer
          return (
            <tr key={t.id} onClick={() => onOpen(t.id)}>
              <td className="muted small">{formatLocal(t.createdAt)}</td>
              <td className="mono">{t.id}</td>
              <td className="mono small">{t.data?.txnId}</td>
              <td className="small">
                {t.data?.type} / {t.data?.info?.direction}
              </td>
              <td className="small">
                {t.data?.info?.amount} {t.data?.info?.currencyCode}
                {t.data?.info?.cryptoParams?.cryptoChain ? `/${t.data.info.cryptoParams.cryptoChain}` : ''}
              </td>
              <td className="small">{t.data?.applicant?.externalUserId ?? t.externalUserId}</td>
              <td className="mono small" title={t.data?.counterparty?.paymentMethod?.accountId}>
                {truncate(t.data?.counterparty?.paymentMethod?.accountId, 16)}
              </td>
              <td>{t.travelRuleInfo?.status ? <Badge tone={tr.tone} title={tr.meaning}>{tr.value}</Badge> : <span className="muted">—</span>}</td>
              <td>{ans ? <Badge tone={REVIEW_ANSWER_TONE[ans] ?? 'neutral'}>{ans}</Badge> : <span className="muted">{t.review?.reviewStatus ?? '—'}</span>}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
