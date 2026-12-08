import { useCallback, useEffect, useState } from 'react'
import { errorMessage } from '../api/client'
import { getVasp, listVasps, vaspListPath } from '../api/sumsub'
import type { Vasp, VaspRegistration } from '../api/types'
import { JsonView } from '../components/JsonView'
import { Alert, Badge, Button, Card, Checkbox, ExternalLink, Field, Grid, KV, Mono, TextInput } from '../components/ui'
import { protocolBadges } from '../components/VaspPicker'
import { countryName } from '../data/countries'
import { REVIEW_ANSWER_TONE, RISK_TAGS, VASP_TYPES } from '../data/enums'
import { useNav } from '../state/AppContext'
import { formatLocal } from '../util/format'
import { useLocalState } from '../util/storage'

const PAGE = 50

function responsivenessBadge(s: Vasp['responsivenessStatus']) {
  if (!s) return <span className="muted">—</span>
  const tone = s === 'responsive' ? 'ok' : s === 'nonResponsive' ? 'bad' : 'neutral'
  return <Badge tone={tone}>{s}</Badge>
}

function typesOf(v: Vasp): string[] {
  if (Array.isArray(v.types) && v.types.length) return v.types
  if (v.type) return [v.type]
  return []
}

export function Vasps() {
  const nav = useNav()
  const [q, setQ] = useLocalState('vasps:q', '')
  const [topLevelOnly, setTopLevelOnly] = useLocalState('vasps:top', true)
  const [includeHidden, setIncludeHidden] = useLocalState('vasps:hidden', false)
  const [testOnly, setTestOnly] = useLocalState('vasps:test', false)
  const [offset, setOffset] = useState(0)
  const [items, setItems] = useState<Vasp[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Vasp | null>(null)
  const [detailBusy, setDetailBusy] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)

  const load = useCallback(
    async (off: number) => {
      setBusy(true)
      setError(null)
      try {
        const res = await listVasps({ q, limit: PAGE, offset: off, topLevelOnly, includeHidden })
        setItems(res.list?.items ?? [])
        setTotal(res.list?.totalItems ?? null)
        setOffset(off)
      } catch (e) {
        setError(errorMessage(e))
      } finally {
        setBusy(false)
      }
    },
    [q, topLevelOnly, includeHidden],
  )

  const openDetail = useCallback(async (id: string) => {
    setSelectedId(id)
    setDetail(null)
    setDetailError(null)
    setDetailBusy(true)
    try {
      setDetail(await getVasp(id))
    } catch (e) {
      setDetailError(errorMessage(e))
    } finally {
      setDetailBusy(false)
    }
  }, [])

  // initial load + prefill
  useEffect(() => {
    const p = nav.consumePrefill()
    void load(0)
    if (p?.vaspId) void openDetail(p.vaspId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // debounce search
  useEffect(() => {
    const t = window.setTimeout(() => void load(0), 350)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, topLevelOnly, includeHidden])

  const shown = testOnly ? items.filter((v) => v.testOnly) : items

  return (
    <div className="vasps-layout">
      <Card
        title="VASP directory"
        subtitle={`GET ${vaspListPath({ q, limit: PAGE, offset, topLevelOnly, includeHidden })}`}
        actions={
          <Button type="button" onClick={() => void load(offset)} loading={busy}>
            Reload
          </Button>
        }
      >
        <Grid cols={2}>
          <Field label="Search (q)" hint="People know brand names, not legal entities — search as the user types">
            <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="binance, kraken, test…" />
          </Field>
          <div className="stack tiny-gap">
            <Checkbox label="Top-level (umbrella) VASPs only" checked={topLevelOnly} onChange={setTopLevelOnly} hint="parentVaspId=$null — recommended for end-user pickers" />
            <Checkbox label="Include hidden" checked={includeHidden} onChange={setIncludeHidden} hint="illicit actors / inactive / infrastructure — attribution only, never show to users" />
            <Checkbox label="Only Sandbox test VASPs (client-side filter on testOnly)" checked={testOnly} onChange={setTestOnly} hint="the counterparty you use to rehearse exchanges" />
          </div>
        </Grid>
        {error && <Alert kind="bad">{error}</Alert>}
        <div className="row space">
          <span className="muted">
            {total != null ? `${total.toLocaleString()} total` : ''} · showing {shown.length}
            {testOnly ? ` test VASP(s) on this page` : ''}
          </span>
          <span className="row">
            <Button type="button" disabled={offset === 0 || busy} onClick={() => void load(Math.max(0, offset - PAGE))}>
              ← Prev
            </Button>
            <span className="muted">
              {offset + 1}–{offset + items.length}
            </span>
            <Button type="button" disabled={busy || (total != null ? offset + PAGE >= total : items.length < PAGE)} onClick={() => void load(offset + PAGE)}>
              Next →
            </Button>
          </span>
        </div>
        <table className="table clickable">
          <thead>
            <tr>
              <th>Name</th>
              <th>Type</th>
              <th>Protocols</th>
              <th>Responsive</th>
              <th>Risk</th>
              <th>Flags</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((v) => (
              <tr key={v.id} className={selectedId === v.id ? 'selected' : ''} onClick={() => void openDetail(v.id)}>
                <td>
                  <strong>{v.name ?? v.id}</strong>
                  <div className="muted mono tiny">{v.id}</div>
                </td>
                <td className="small">{typesOf(v).join(', ') || <span className="muted">—</span>}</td>
                <td>
                  <span className="row wrap tiny-gap">{protocolBadges(v)}</span>
                </td>
                <td>{responsivenessBadge(v.responsivenessStatus)}</td>
                <td>
                  <span className="row wrap tiny-gap">
                    {v.riskScoreAnswer && <Badge tone={REVIEW_ANSWER_TONE[v.riskScoreAnswer] ?? 'neutral'}>{v.riskScoreAnswer}</Badge>}
                    {(v.riskTags ?? []).slice(0, 2).map((t) => (
                      <Badge key={t} tone="bad" title={RISK_TAGS[t]}>
                        {t}
                      </Badge>
                    ))}
                  </span>
                </td>
                <td>
                  <span className="row wrap tiny-gap">
                    {v.testOnly && <Badge tone="warn">test</Badge>}
                    {v.hidden && <Badge tone="bad">hidden</Badge>}
                    {v.parentVaspId && <Badge tone="neutral">child</Badge>}
                    {v.childrenVasps?.length ? <Badge tone="info">{v.childrenVasps.length} children</Badge> : null}
                  </span>
                </td>
              </tr>
            ))}
            {!busy && shown.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  No VASPs match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      <Card title={detail?.name ?? (selectedId ? 'Loading…' : 'VASP details')} subtitle={selectedId ? `GET /resources/api/vasps/${selectedId}/one` : 'Select a VASP on the left'}>
        {detailError && <Alert kind="bad">{detailError}</Alert>}
        {detailBusy && <p className="muted">Loading…</p>}
        {detail && <VaspDetail v={detail} onOpen={(id) => void openDetail(id)} />}
      </Card>
    </div>
  )
}

function VaspDetail({ v, onOpen }: { v: Vasp; onOpen: (id: string) => void }) {
  const nav = useNav()
  const regs: VaspRegistration[] = v.companyInfo ? (Array.isArray(v.companyInfo.list) ? v.companyInfo.list : [v.companyInfo]) : []
  return (
    <div className="stack">
      <div className="row wrap">
        <Button type="button" variant="primary" onClick={() => nav.navigate('before', { vaspId: v.id, vaspName: v.name })}>
          Use as counterparty in Withdrawal
        </Button>
        <Button type="button" onClick={() => nav.navigate('after', { vaspId: v.id, vaspName: v.name })}>
          Use in Deposit
        </Button>
      </div>
      <KV
        rows={[
          ['id', <Mono>{v.id}</Mono>],
          ['Types', typesOf(v).length ? typesOf(v).map((t) => `${t}${VASP_TYPES[t] ? ` — ${VASP_TYPES[t]}` : ''}`).join('; ') : null],
          ['Protocols', <span className="row wrap tiny-gap">{protocolBadges(v).length ? protocolBadges(v) : <span className="muted">none — counterpartyVaspNotReachable if you share no protocol</span>}</span>],
          ['Responsiveness', responsivenessBadge(v.responsivenessStatus)],
          ['Essential checks', v.essentialChecksStatus ? <Badge tone={v.essentialChecksStatus === 'rejected' ? 'bad' : 'neutral'}>{v.essentialChecksStatus}</Badge> : null],
          ['Due diligence', v.dueDiligenceStatus ? <Badge tone="neutral">{v.dueDiligenceStatus}</Badge> : null],
          ['Risk score answer', v.riskScoreAnswer ? <Badge tone={REVIEW_ANSWER_TONE[v.riskScoreAnswer] ?? 'neutral'}>{v.riskScoreAnswer}</Badge> : null],
          [
            'Risk tags',
            v.riskTags?.length ? (
              <span className="row wrap tiny-gap">
                {v.riskTags.map((t) => (
                  <Badge key={t} tone="bad" title={RISK_TAGS[t]}>
                    {t}
                  </Badge>
                ))}
              </span>
            ) : (
              <Badge tone="ok">none</Badge>
            ),
          ],
          ['URL', v.url ? <ExternalLink href={v.url.startsWith('http') ? v.url : `https://${v.url}`}>{v.url}</ExternalLink> : null],
          ['Email', v.email],
          ['Flags', <span className="row wrap tiny-gap">{v.testOnly && <Badge tone="warn">testOnly</Badge>}{v.hidden && <Badge tone="bad">hidden</Badge>}{!v.testOnly && !v.hidden && <span className="muted">—</span>}</span>],
          ['Created', formatLocal(v.createdAt)],
          [
            'Parent VASP',
            v.parentVaspId ? (
              <button className="linklike mono" onClick={() => onOpen(v.parentVaspId!)}>
                {v.parentVaspId}
              </button>
            ) : null,
          ],
          ['verificationId', v.verificationId ? <Mono>{v.verificationId}</Mono> : null],
        ]}
      />

      {regs.length > 0 && (
        <div className="subcard">
          <h4>Registrations ({regs.length})</h4>
          <table className="table compact">
            <thead>
              <tr>
                <th>Legal name</th>
                <th>Country</th>
                <th>Status</th>
                <th>Supervisor</th>
                <th>License / Reg. no.</th>
                <th>Score</th>
              </tr>
            </thead>
            <tbody>
              {regs.map((r, i) => (
                <tr key={i}>
                  <td>{r.legalName ?? <span className="muted">—</span>}</td>
                  <td title={countryName(r.licenseAuthority ?? r.address?.country)}>{r.licenseAuthority ?? r.address?.country ?? '—'}</td>
                  <td>{r.status ? <Badge tone={r.status === 'licensed' || r.status === 'regulated' ? 'ok' : r.status === 'unlicensed' ? 'warn' : 'neutral'}>{r.status}</Badge> : '—'}</td>
                  <td className="small">{r.supervisorAuthority ?? '—'}</td>
                  <td className="mono small">{[r.licenseNumber, r.registrationNumber].filter(Boolean).join(' / ') || '—'}</td>
                  <td>{r.score ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {v.childrenVasps && v.childrenVasps.length > 0 && (
        <div className="subcard">
          <h4>Child entities ({v.childrenVasps.length})</h4>
          <ul className="plain">
            {v.childrenVasps.map((c) => (
              <li key={c.id} className="row wrap">
                <button className="linklike" onClick={() => onOpen(c.id)}>
                  {c.name ?? c.id}
                </button>
                {protocolBadges(c)}
                {c.testOnly && <Badge tone="warn">test</Badge>}
                <span className="muted mono tiny">{c.id}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <JsonView value={v} />
    </div>
  )
}
