import { useCallback, useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../api/client'
import { getTxn, queryTxns } from '../api/sumsub'
import type { KytTxn } from '../api/types'
import { ScenarioBrief, ScenarioPicker } from '../components/ScenarioPicker'
import { OwnershipCard, TrOwnershipCard, TxnStatusLine } from '../components/TxnActionCards'
import { TxnResult } from '../components/TxnResult'
import { Alert, Badge, Button, Card, Checkbox, ExternalLink, Field, Mono, TextInput } from '../components/ui'
import { REVIEW_ANSWER_TONE, trStatusMeta } from '../data/enums'
import { defaultScenarioId, findScenario } from '../model/scenarios'
import { rememberTxn, useNav } from '../state/AppContext'
import { formatLocal, truncate } from '../util/format'
import { useLocalState } from '../util/storage'

function needsAnswer(t: KytTxn): boolean {
  return Boolean(t.needMasking || t.travelRuleInfo?.needApplicantOwnershipConfirmation)
}

export function IncomingRequests() {
  const nav = useNav()
  const [scenarioId, setScenarioId] = useLocalState('incoming:scenario', () => defaultScenarioId('incoming'))
  const [activeId, setActiveId] = useLocalState('incoming:activeTxnId', '')
  const [onlyPending, setOnlyPending] = useLocalState('incoming:onlyPending', true)
  const [inbox, setInbox] = useState<KytTxn[] | null>(null)
  const [inboxBusy, setInboxBusy] = useState(false)
  const [inboxError, setInboxError] = useState<string | null>(null)
  const [txn, setTxn] = useState<KytTxn | null>(null)
  const [loadBusy, setLoadBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const scenario = findScenario(scenarioId) ?? findScenario(defaultScenarioId('incoming'))!

  const open = useCallback(
    async (id: string) => {
      setLoadBusy(true)
      setLoadError(null)
      try {
        const t = await getTxn(id)
        setTxn(t)
        setActiveId(id)
        rememberTxn({ id: t.id, txnId: t.data?.txnId, flow: 'lookup', direction: t.data?.info?.direction, amount: t.data?.info?.amount, currencyCode: t.data?.info?.currencyCode, trStatus: t.travelRuleInfo?.status, reviewAnswer: t.review?.reviewResult?.reviewAnswer, at: Date.now() })
      } catch (e) {
        setLoadError(errorMessage(e))
      } finally {
        setLoadBusy(false)
      }
    },
    [setActiveId],
  )

  const refreshInbox = useCallback(async () => {
    setInboxBusy(true)
    setInboxError(null)
    try {
      const res = await queryTxns([{ field: 'data.type', op: '', value: 'travelRule' }], '-createdAt', 100)
      setInbox(res.list?.items ?? [])
    } catch (e) {
      setInboxError(errorMessage(e))
    } finally {
      setInboxBusy(false)
    }
  }, [])

  useEffect(() => {
    const p = nav.consumePrefill()
    if (p?.scenarioId && findScenario(p.scenarioId)?.group === 'incoming') setScenarioId(p.scenarioId)
    if (p?.txnId) void open(p.txnId)
    else if (activeId) void open(activeId)
    void refreshInbox()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const shown = useMemo(() => (inbox ?? []).filter((t) => (onlyPending ? needsAnswer(t) : true)), [inbox, onlyPending])

  const onTxn = (t: KytTxn) => {
    setTxn(t)
    setActiveId(t.id)
    // keep the inbox row in sync
    setInbox((list) => (list ? list.map((x) => (x.id === t.id ? t : x)) : list))
  }

  return (
    <div className="stack">
      <ScenarioPicker group="incoming" value={scenario.id} onChange={setScenarioId} />
      <ScenarioBrief scenario={scenario} />

      <Card
        title="Inbox — Travel Rule transactions on our account"
        subtitle={
          <span>
            <Mono>GET /resources/kyt/txns/query/-;data.type=travelRule?order=-createdAt&limit=100</Mono>, filtered client-side on the two answer flags. In production this is driven by the <Mono>applicantKytTxnCreated</Mono> webhook, not by polling.
          </span>
        }
        actions={
          <Button type="button" onClick={() => void refreshInbox()} loading={inboxBusy}>
            Refresh
          </Button>
        }
      >
        <div className="row wrap">
          <Checkbox label="Only requests still waiting on us" checked={onlyPending} onChange={setOnlyPending} hint="needMasking or needApplicantOwnershipConfirmation is true" />
          <span className="muted small">
            {inbox ? `${shown.length} shown of ${inbox.length} fetched` : ''}
          </span>
        </div>
        {inboxError && <Alert kind="bad">{inboxError}</Alert>}
        {inbox && shown.length === 0 && (
          <Alert kind="info" title={onlyPending ? 'Nothing waiting on us' : 'No Travel Rule transactions'}>
            To get a request in Sandbox: dashboard → <em>Transactions and travel rule → Transactions → Create sample transaction → Travel rule (simulate inbound transfer)</em>, with a test VASP as counterparty. It lands here within seconds. The simulate step has no API.{' '}
            <ExternalLink href="https://cockpit.sumsub.com/checkus/home?sbx=true">Open sandbox dashboard</ExternalLink>
          </Alert>
        )}
        {shown.length > 0 && (
          <table className="table compact clickable">
            <thead>
              <tr>
                <th>created</th>
                <th>Sumsub id</th>
                <th>dir</th>
                <th>our user (applicant)</th>
                <th>wallet to confirm</th>
                <th>counterparty VASP</th>
                <th>hash</th>
                <th>flags</th>
                <th>TR status</th>
                <th>review</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => {
                const st = trStatusMeta(t.travelRuleInfo?.status)
                const ans = t.review?.reviewResult?.reviewAnswer
                return (
                  <tr key={t.id} className={activeId === t.id ? 'selected' : ''} onClick={() => void open(t.id)}>
                    <td className="muted small">{formatLocal(t.createdAt)}</td>
                    <td className="mono small">{t.id}</td>
                    <td className="small">{t.data?.info?.direction}</td>
                    <td className="small">{t.data?.applicant?.externalUserId ?? t.externalUserId}</td>
                    <td className="mono small" title={t.data?.applicant?.paymentMethod?.accountId}>
                      {truncate(t.data?.applicant?.paymentMethod?.accountId, 16)}
                    </td>
                    <td className="mono small">{t.travelRuleInfo?.counterpartyVaspId ? truncate(t.travelRuleInfo.counterpartyVaspId, 12) : <span className="muted">—</span>}</td>
                    <td className="small">{t.data?.info?.paymentTxnId ? <Badge tone="ok">settled</Badge> : <span className="muted">not yet</span>}</td>
                    <td>
                      <span className="row wrap tiny-gap">
                        {t.needMasking && <Badge tone="warn">needMasking</Badge>}
                        {t.travelRuleInfo?.needApplicantOwnershipConfirmation && <Badge tone="warn">needOwnership</Badge>}
                        {!needsAnswer(t) && <Badge tone="neutral">answered</Badge>}
                      </span>
                    </td>
                    <td>
                      <Badge tone={st.tone} title={st.meaning}>
                        {st.value}
                      </Badge>
                    </td>
                    <td>{ans ? <Badge tone={REVIEW_ANSWER_TONE[ans] ?? 'neutral'}>{ans}</Badge> : <span className="muted">{t.review?.reviewStatus ?? '—'}</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        <Field label="…or open a request by Sumsub id (kytTxnId from the webhook)" inline>
          <div className="row">
            <TextInput mono value={activeId} onChange={(e) => setActiveId(e.target.value.trim())} placeholder="kytTxnId" style={{ width: 280 }} />
            <Button type="button" disabled={!activeId} loading={loadBusy} onClick={() => void open(activeId)}>
              Open
            </Button>
          </div>
        </Field>
        {loadError && <Alert kind="bad">{loadError}</Alert>}
      </Card>

      {txn && (
        <>
          <Card title={`Request ${txn.id}`} subtitle="Our user is data.applicant; the wallet to confirm is data.applicant.paymentMethod.accountId. data.counterparty stays masked until response one." actions={<Button type="button" variant="ghost" onClick={() => setTxn(null)}>Close</Button>}>
            <TxnStatusLine txn={txn} />
            {!txn.travelRuleInfo && <Alert kind="warn">No travelRuleInfo — this is not a Travel Rule exchange.</Alert>}
            {txn.travelRuleInfo && !needsAnswer(txn) && <Alert kind="ok">Both flags are false — already answered (manually, by WAB automation, or by a registered payment method). Re-sending is allowed but not needed.</Alert>}
            {txn.data?.info?.paymentTxnId && <Alert kind="info">info.paymentTxnId is populated: the transfer already settled. The address in question is one our user SENT from (see the fifth scenario). Same two responses.</Alert>}
            <TxnResult txn={txn} onChange={onTxn} flow="lookup" actions={false} />
          </Card>
          <OwnershipCard step="Response 1" txnId={activeId} onTxnIdChange={setActiveId} onResult={onTxn} walletHint={txn.data?.applicant?.paymentMethod?.accountId} />
          <TrOwnershipCard step="Response 2" txnId={activeId} onTxnIdChange={setActiveId} onResult={onTxn} defaultApplicantId={txn.applicantId} />
        </>
      )}
    </div>
  )
}
