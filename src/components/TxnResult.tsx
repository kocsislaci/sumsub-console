import { useState } from 'react'
import { errorMessage } from '../api/client'
import { cancelTravelRuleTxn, confirmOwnership, getTxn, linkBlockchainTxn, rescoreTxn, setTravelRuleOwnership, updateApplicantWalletAddress } from '../api/sumsub'
import type { KytTxn, TxnParticipant } from '../api/types'
import { REVIEW_ANSWER_TONE, trStatusMeta } from '../data/enums'
import { rememberTxn, useNav } from '../state/AppContext'
import { copyToClipboard, dashboardApplicantUrl, dashboardTxnUrl, formatLocal, safeJsonParse } from '../util/format'
import { JsonView } from './JsonView'
import { Alert, Badge, Button, Collapsible, ExternalLink, Field, Grid, KV, Mono, TextArea, TextInput } from './ui'

interface Props {
  txn: KytTxn
  onChange: (txn: KytTxn) => void
  flow?: 'withdrawal' | 'deposit' | 'lookup'
  /** Render the inline lifecycle actions. The Withdrawal/Deposit pages turn this off and use the dedicated step cards instead. */
  actions?: boolean
}

function participantSummary(p: TxnParticipant | undefined, masked?: boolean) {
  if (!p) return <span className="muted">—</span>
  const name = p.fullName || [p.firstName ?? p.firstNameEn, p.lastName ?? p.lastNameEn].filter(Boolean).join(' ')
  return (
    <div className="stack tiny-gap">
      <div>
        <strong>{name || <span className="muted">no name</span>}</strong> {p.type && <Badge tone="neutral">{p.type}</Badge>} {masked && <Badge tone="warn">masked</Badge>}
      </div>
      {p.externalUserId && (
        <div>
          externalUserId <Mono>{p.externalUserId}</Mono>
        </div>
      )}
      {p.paymentMethod?.accountId && (
        <div>
          wallet <Mono>{p.paymentMethod.accountId}</Mono> {p.paymentMethod.type && <span className="muted">({p.paymentMethod.type})</span>}
        </div>
      )}
      {p.institutionInfo?.internalId && (
        <div>
          VASP <Mono>{p.institutionInfo.internalId}</Mono> {p.institutionInfo.name && <span className="muted">{p.institutionInfo.name}</span>}
        </div>
      )}
    </div>
  )
}

export function TxnResult({ txn, onChange, flow = 'lookup', actions = true }: Props) {
  const nav = useNav()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [hash, setHash] = useState('')
  const [newAddress, setNewAddress] = useState('')
  const [ownerApplicantId, setOwnerApplicantId] = useState('')
  const [ownerInline, setOwnerInline] = useState('{\n  "fullName": "",\n  "fullNameEn": "",\n  "externalUserId": "",\n  "type": "individual"\n}')
  const [ownerMode, setOwnerMode] = useState<'applicantId' | 'inline'>('applicantId')

  const tr = txn.travelRuleInfo
  const status = trStatusMeta(tr?.status)
  const review = txn.review
  const answer = review?.reviewResult?.reviewAnswer
  const data = txn.data
  const direction = data?.info?.direction
  const hasHash = Boolean(data?.info?.paymentTxnId)

  const remember = (t: KytTxn) =>
    rememberTxn({
      id: t.id,
      txnId: t.data?.txnId,
      flow,
      direction: t.data?.info?.direction,
      amount: t.data?.info?.amount,
      currencyCode: t.data?.info?.currencyCode,
      trStatus: t.travelRuleInfo?.status,
      reviewAnswer: t.review?.reviewResult?.reviewAnswer,
      at: Date.now(),
    })

  const run = async (label: string, fn: () => Promise<KytTxn | null>, successNote?: string) => {
    setBusy(label)
    setError(null)
    setNotice(null)
    try {
      const updated = await fn()
      if (updated) {
        onChange(updated)
        remember(updated)
      }
      if (successNote) setNotice(successNote)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const refresh = () => run('refresh', () => getTxn(txn.id))

  return (
    <div className="txn-result">
      <div className="txn-head">
        <div>
          <div className="row wrap">
            <Badge tone={status.tone} title={status.meaning}>
              TR: {status.value}
            </Badge>
            <Badge tone={status.final ? 'neutral' : 'info'}>{tr?.status ? (status.final ? 'final' : 'open') : 'no TR status'}</Badge>
            {answer && <Badge tone={REVIEW_ANSWER_TONE[answer] ?? 'neutral'}>review: {answer}</Badge>}
            {review?.reviewStatus && <Badge tone="neutral">reviewStatus: {review.reviewStatus}</Badge>}
            {typeof txn.score === 'number' && <Badge tone="neutral">score {txn.score}</Badge>}
            {tr?.protocolName && <Badge tone="info">protocol: {tr.protocolName}</Badge>}
            {txn.needMasking && <Badge tone="warn">needMasking</Badge>}
            {tr?.needApplicantOwnershipConfirmation && <Badge tone="warn">needApplicantOwnershipConfirmation</Badge>}
            {txn.txnInactive && <Badge tone="neutral">inactive</Badge>}
          </div>
          <p className="muted small">{status.meaning}</p>
        </div>
        <div className="row">
          <Button type="button" onClick={refresh} loading={busy === 'refresh'}>
            Refresh
          </Button>
          <ExternalLink href={dashboardTxnUrl(txn.id, txn.clientId)}>Open in dashboard</ExternalLink>
        </div>
      </div>

      {error && <Alert kind="bad">{error}</Alert>}
      {notice && <Alert kind="ok">{notice}</Alert>}

      <Grid cols={2}>
        <KV
          rows={[
            [
              'Sumsub id (kytTxnId)',
              <span className="row">
                <Mono>{txn.id}</Mono>
                <Button type="button" variant="ghost" onClick={() => copyToClipboard(txn.id)}>
                  copy
                </Button>
              </span>,
            ],
            ['Your txnId', data?.txnId ? <Mono>{data.txnId}</Mono> : null],
            ['Type / direction', `${data?.type ?? '—'} / ${direction ?? '—'}`],
            ['Amount', data?.info ? `${data.info.amount} ${data.info.currencyCode}${data.info.cryptoParams?.cryptoChain ? ` on ${data.info.cryptoParams.cryptoChain}` : ''}` : null],
            ['In default currency', data?.info?.amountInDefaultCurrency != null ? `${data.info.amountInDefaultCurrency} ${data.info.defaultCurrencyCode ?? ''}` : <span className="muted">not set — thresholds skipped</span>],
            ['paymentTxnId (on-chain)', hasHash ? <Mono>{data?.info?.paymentTxnId}</Mono> : <span className="muted">none — before-settlement exchange</span>],
            ['txnDate / createdAt', `${formatLocal(data?.txnDate)} / ${formatLocal(txn.createdAt)}`],
          ]}
        />
        <KV
          rows={[
            [
              'Applicant (Sumsub)',
              txn.applicantId ? (
                <span className="row">
                  <Mono>{txn.applicantId}</Mono>
                  <ExternalLink href={dashboardApplicantUrl(txn.applicantId)}>open</ExternalLink>
                </span>
              ) : null,
            ],
            ['Applicant VASP', tr?.applicantVaspId ? <Mono>{tr.applicantVaspId}</Mono> : null],
            [
              'Counterparty VASP',
              tr?.counterpartyVaspId ? (
                <span className="row">
                  <Mono>{tr.counterpartyVaspId}</Mono>
                  <Button type="button" variant="ghost" onClick={() => nav.navigate('vasps', { vaspId: tr.counterpartyVaspId })}>
                    view
                  </Button>
                </span>
              ) : (
                <span className="muted">not attributed</span>
              ),
            ],
            ['Counterparty applicant', txn.counterpartyApplicantId ? <Mono>{txn.counterpartyApplicantId}</Mono> : null],
            ['clientId', txn.clientId ? <Mono>{txn.clientId}</Mono> : null],
            [
              'Matched rules',
              txn.scoringResult?.matchedRules?.length ? (
                <ul className="plain">
                  {txn.scoringResult.matchedRules.map((r, i) => (
                    <li key={r.id ?? i}>
                      <Mono>{r.name}</Mono> {r.title} {typeof r.score === 'number' && <Badge tone="neutral">+{r.score}</Badge>} {r.action && <Badge tone="info">{r.action}</Badge>} {r.dryRun && <Badge tone="neutral">dry run</Badge>}
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="muted">none</span>
              ),
            ],
          ]}
        />
      </Grid>

      <Grid cols={2}>
        <div className="subcard">
          <h4>data.applicant — your user</h4>
          {participantSummary(data?.applicant)}
        </div>
        <div className="subcard">
          <h4>data.counterparty — other side</h4>
          {participantSummary(data?.counterparty, txn.needMasking)}
        </div>
      </Grid>

      {actions && (
        <>
          <Collapsible title="Originator actions — finalise or cancel (before-settlement exchanges you created)" defaultOpen={flow === 'withdrawal'}>
            <p className="hint">
              After you broadcast, send the hash so the exchange moves <Mono>completed → finished</Mono>. If the user abandoned the withdrawal, cancel instead so the counterparty's queue is not left occupied.
            </p>
            <Grid cols={2}>
              <Field label="On-chain hash → PATCH data/info { paymentTxnId }">
                <div className="row">
                  <TextInput mono value={hash} onChange={(e) => setHash(e.target.value.trim())} placeholder="0x… / txid" />
                  <Button type="button" variant="primary" disabled={!hash} loading={busy === 'finalize'} onClick={() => run('finalize', () => linkBlockchainTxn(txn.id, hash), 'Hash linked. Status should move towards finished.')}>
                    Link hash
                  </Button>
                </div>
              </Field>
              <Field label="Cancel exchange → POST /resources/api/tr/{id}/cancel">
                <div className="row">
                  <Button
                    type="button"
                    variant="danger"
                    loading={busy === 'cancel'}
                    onClick={() => {
                      if (!confirm(`Cancel Travel Rule exchange ${txn.id}? This is final.`)) return
                      void run(
                        'cancel',
                        async () => {
                          const r = await cancelTravelRuleTxn(txn.id)
                          setNotice(`Cancel result: ${r.status ?? '?'}${r.message ? ` — ${r.message}` : ''}`)
                          return getTxn(txn.id)
                        },
                      )
                    }}
                  >
                    Cancel exchange
                  </Button>
                  <span className="hint">Responses: done, unknown, alreadyFinal, invalidTransaction, alreadyCancelled</span>
                </div>
              </Field>
            </Grid>
          </Collapsible>

          <Collapsible title="Beneficiary actions — answer an incoming request (two responses, in order)" defaultOpen={Boolean(txn.needMasking || tr?.needApplicantOwnershipConfirmation)}>
            <p className="hint">
              1) <Mono>needMasking</Mono> true → confirm the wallet is yours. 2) <Mono>needApplicantOwnershipConfirmation</Mono> true → say whose it is. Response two alone returns 200 but pins the exchange at onHold forever.
            </p>
            <Grid cols={2}>
              <Field label={`Response one — is ${data?.applicant?.paymentMethod?.accountId ?? 'this wallet'} ours?`} hint={txn.needMasking ? 'Needed now' : 'Already answered (needMasking=false) — calls still allowed'}>
                <div className="row">
                  <Button type="button" variant="primary" loading={busy === 'confirmed'} onClick={() => run('confirmed', () => confirmOwnership(txn.id, 'confirmed'), 'Ownership confirmed; counterparty data unmasked.')}>
                    Confirm ownership
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    loading={busy === 'unconfirmed'}
                    onClick={() => {
                      if (!confirm('Reject ownership? The exchange ends at unconfirmedOwnership and the counterparty will normally not proceed.')) return
                      void run('unconfirmed', () => confirmOwnership(txn.id, 'unconfirmed'), 'Ownership rejected.')
                    }}
                  >
                    Reject ownership
                  </Button>
                </div>
              </Field>
              <Field label="Response two — whose wallet is it?" hint={tr?.needApplicantOwnershipConfirmation ? 'Needed now' : 'Not currently required by this transaction'}>
                <div className="stack">
                  <div className="row">
                    <label className="radio">
                      <input type="radio" checked={ownerMode === 'applicantId'} onChange={() => setOwnerMode('applicantId')} /> existing applicantId
                    </label>
                    <label className="radio">
                      <input type="radio" checked={ownerMode === 'inline'} onChange={() => setOwnerMode('inline')} /> inline participant
                    </label>
                  </div>
                  {ownerMode === 'applicantId' ? (
                    <div className="row">
                      <TextInput mono value={ownerApplicantId} onChange={(e) => setOwnerApplicantId(e.target.value.trim())} placeholder={txn.applicantId ?? 'applicantId'} />
                      <Button
                        type="button"
                        variant="primary"
                        loading={busy === 'owner'}
                        disabled={!(ownerApplicantId || txn.applicantId)}
                        onClick={() => run('owner', () => setTravelRuleOwnership(txn.id, { applicantId: ownerApplicantId || txn.applicantId! }), 'Applicant attached.')}
                      >
                        Identify user
                      </Button>
                    </div>
                  ) : (
                    <div className="stack">
                      <TextArea mono rows={6} value={ownerInline} onChange={(e) => setOwnerInline(e.target.value)} />
                      <Button
                        type="button"
                        variant="primary"
                        loading={busy === 'owner'}
                        onClick={() => {
                          const parsed = safeJsonParse<TxnParticipant>(ownerInline)
                          if (!parsed.ok) {
                            setError(`Inline participant JSON invalid: ${parsed.error}`)
                            return
                          }
                          void run('owner', () => setTravelRuleOwnership(txn.id, { applicantParticipant: parsed.value }), 'Participant attached.')
                        }}
                      >
                        Identify user (inline)
                      </Button>
                    </div>
                  )}
                </div>
              </Field>
            </Grid>
          </Collapsible>

          <Collapsible title="Other actions">
            <Grid cols={2}>
              <Field label="Correct originator wallet → PATCH applicantWalletAddress" hint="Travel Rule transactions only; when the on-chain transfer used a different address">
                <div className="row">
                  <TextInput mono value={newAddress} onChange={(e) => setNewAddress(e.target.value.trim())} placeholder="new wallet address" />
                  <Button type="button" disabled={!newAddress} loading={busy === 'addr'} onClick={() => run('addr', () => updateApplicantWalletAddress(txn.id, newAddress), 'Applicant wallet address updated.')}>
                    Update
                  </Button>
                </div>
              </Field>
              <Field label="Re-score → POST /-/score" hint="Re-runs your KYT rules against the current data">
                <Button type="button" loading={busy === 'score'} onClick={() => run('score', () => rescoreTxn(txn.id), 'Re-scored.')}>
                  Re-score
                </Button>
              </Field>
            </Grid>
          </Collapsible>
        </>
      )}

      <JsonView value={txn} title="Raw transaction JSON" />
    </div>
  )
}
