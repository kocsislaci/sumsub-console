import { useCallback, useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../api/client'
import { addApplicantPaymentMethod, checkApplicantExists, getApplicant, getApplicantByExternalUserId, listApplicantActions } from '../api/sumsub'
import type { AddPaymentMethodRequest, Applicant, ApplicantAction, PaymentMethod, PaymentMethodData } from '../api/types'
import { AssetPicker, EMPTY_ASSET, type AssetValue } from '../components/AssetPicker'
import { CountryInput } from '../components/CountryInput'
import { applicantDisplayName } from '../components/ExchangeForm'
import { JsonView } from '../components/JsonView'
import { Alert, Badge, Button, Card, Collapsible, ExternalLink, Field, Grid, KV, Mono, Select, TextInput } from '../components/ui'
import { countryName } from '../data/countries'
import { REVIEW_ANSWER_TONE } from '../data/enums'
import { forgetApplicant, loadKnownApplicants, rememberApplicant, useNav, type KnownApplicant } from '../state/AppContext'
import { dashboardApplicantUrl, formatLocal, prune, sha256 } from '../util/format'
import { useLocalState } from '../util/storage'

const PM_TYPES = [
  { value: 'cryptoWallet', label: 'cryptoWallet', hint: 'Pre-answers both incoming Travel Rule questions' },
  { value: 'bankAccount', label: 'bankAccount' },
  { value: 'bankCard', label: 'bankCard' },
  { value: 'eWallet', label: 'eWallet' },
  { value: 'other', label: 'other' },
]

const ISSUER_TYPES = [
  { value: '', label: '— not set —' },
  { value: 'license', label: 'license — issued by you (the license holder)' },
  { value: 'applicant', label: 'applicant — issued by an applicant under your license' },
]

export function Applicants() {
  const nav = useNav()
  const [applicantIdInput, setApplicantIdInput] = useLocalState('applicants:id', '')
  const [extInput, setExtInput] = useLocalState('applicants:ext', '')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [applicant, setApplicant] = useState<Applicant | null>(null)
  const [known, setKnown] = useState<KnownApplicant[]>(() => loadKnownApplicants())

  const remember = useCallback((a: Applicant) => {
    rememberApplicant({ id: a.id, externalUserId: a.externalUserId, name: applicantDisplayName(a), type: a.type, reviewAnswer: a.review?.reviewResult?.reviewAnswer, at: Date.now() })
    setKnown(loadKnownApplicants())
  }, [])

  const load = useCallback(
    async (kind: 'id' | 'ext' | 'exists', value: string) => {
      setBusy(kind)
      setError(null)
      setNotice(null)
      try {
        if (kind === 'exists') {
          const r = await checkApplicantExists(value)
          if (!r.exists || !r.applicant) {
            setApplicant(null)
            setNotice(`No applicant with externalUserId "${value}" under this license (exists=false).`)
            return
          }
          // The existence endpoint returns a subset; fetch the full view for display.
          const full = await getApplicant(r.applicant.id)
          setApplicant(full)
          remember(full)
          setApplicantIdInput(full.id)
          setNotice(`exists=true → loaded applicant ${full.id}.`)
          return
        }
        const a = kind === 'id' ? await getApplicant(value) : await getApplicantByExternalUserId(value)
        setApplicant(a)
        remember(a)
        setApplicantIdInput(a.id)
        if (a.externalUserId) setExtInput(a.externalUserId)
      } catch (e) {
        setError(errorMessage(e))
      } finally {
        setBusy(null)
      }
    },
    [remember, setApplicantIdInput, setExtInput],
  )

  useEffect(() => {
    const p = nav.consumePrefill()
    if (p?.applicantId) void load('id', p.applicantId)
    else if (p?.applicantExternalUserId) void load('ext', p.applicantExternalUserId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="stack">
      <Card title="Applicants" subtitle="There is no list endpoint in the public API: applicants are fetched one at a time by Sumsub id or by your externalUserId. Every applicant you open here is remembered locally.">
        {error && <Alert kind="bad">{error}</Alert>}
        {notice && <Alert kind="info">{notice}</Alert>}
        <Grid cols={3}>
          <Field label="By applicantId" hint="GET /resources/applicants/{applicantId}/one">
            <div className="row">
              <TextInput mono value={applicantIdInput} onChange={(e) => setApplicantIdInput(e.target.value.trim())} onKeyDown={(e) => e.key === 'Enter' && applicantIdInput && load('id', applicantIdInput)} />
              <Button type="button" variant="primary" disabled={!applicantIdInput} loading={busy === 'id'} onClick={() => load('id', applicantIdInput)}>
                Open
              </Button>
            </div>
          </Field>
          <Field label="By externalUserId" hint="GET /resources/applicants/-;externalUserId={id}/one">
            <div className="row">
              <TextInput mono value={extInput} onChange={(e) => setExtInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && extInput && load('ext', extInput)} />
              <Button type="button" variant="primary" disabled={!extInput.trim()} loading={busy === 'ext'} onClick={() => load('ext', extInput.trim())}>
                Open
              </Button>
            </div>
          </Field>
          <Field label="Existence check" hint="GET /resources/applicants/-/byExternalUserId/{id} → { exists, applicant? }">
            <Button type="button" disabled={!extInput.trim()} loading={busy === 'exists'} onClick={() => load('exists', extInput.trim())}>
              Check externalUserId exists
            </Button>
          </Field>
        </Grid>

        {known.length > 0 && (
          <Collapsible title={`Known applicants (${known.length}) — opened here or used in exchanges`} defaultOpen={!applicant}>
            <table className="table compact clickable">
              <thead>
                <tr>
                  <th>last seen</th>
                  <th>applicantId</th>
                  <th>externalUserId</th>
                  <th>name</th>
                  <th>type</th>
                  <th>review</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {known.map((k) => (
                  <tr key={k.id} onClick={() => load('id', k.id)}>
                    <td className="muted small">{new Date(k.at).toLocaleString()}</td>
                    <td className="mono">{k.id}</td>
                    <td className="mono">{k.externalUserId}</td>
                    <td>{k.name}</td>
                    <td>{k.type}</td>
                    <td>{k.reviewAnswer ? <Badge tone={REVIEW_ANSWER_TONE[k.reviewAnswer] ?? 'neutral'}>{k.reviewAnswer}</Badge> : <span className="muted">—</span>}</td>
                    <td>
                      <Button
                        type="button"
                        variant="ghost"
                        aria-label="Forget"
                        onClick={(e) => {
                          e.stopPropagation()
                          forgetApplicant(k.id)
                          setKnown(loadKnownApplicants())
                        }}
                      >
                        ×
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Collapsible>
        )}
      </Card>

      {applicant && <ApplicantDetail applicant={applicant} onReload={() => load('id', applicant.id)} />}
      {applicant && <PaymentMethods applicant={applicant} />}
    </div>
  )
}

function ApplicantDetail({ applicant: a, onReload }: { applicant: Applicant; onReload: () => void }) {
  const nav = useNav()
  const info = a.info ?? {}
  const review = a.review as { reviewStatus?: string; reviewResult?: { reviewAnswer?: string; rejectLabels?: string[] }; levelName?: string; reviewDate?: string } | undefined
  const addr = info.addresses?.[0]
  const name = applicantDisplayName(a)
  return (
    <Card
      title={name || a.id}
      subtitle={`GET /resources/applicants/${a.id}/one`}
      actions={
        <>
          <Button type="button" onClick={onReload}>
            Reload
          </Button>
          <Button type="button" variant="primary" onClick={() => nav.navigate('before', { applicantId: a.id, applicantExternalUserId: a.externalUserId })}>
            Use in Withdrawal
          </Button>
          <Button type="button" onClick={() => nav.navigate('after', { applicantId: a.id, applicantExternalUserId: a.externalUserId })}>
            Use in Deposit
          </Button>
        </>
      }
    >
      <Grid cols={2}>
        <KV
          rows={[
            [
              'applicantId',
              <span className="row">
                <Mono>{a.id}</Mono>
                <ExternalLink href={dashboardApplicantUrl(a.id)}>dashboard</ExternalLink>
              </span>,
            ],
            ['externalUserId', a.externalUserId ? <Mono>{a.externalUserId}</Mono> : null],
            ['type', a.type],
            ['createdAt', formatLocal(a.createdAt)],
            ['inspectionId', a.inspectionId ? <Mono>{a.inspectionId}</Mono> : null],
            ['sourceKey', (a as { sourceKey?: string }).sourceKey],
            [
              'review',
              review ? (
                <span className="row wrap">
                  {review.reviewResult?.reviewAnswer && <Badge tone={REVIEW_ANSWER_TONE[review.reviewResult.reviewAnswer] ?? 'neutral'}>{review.reviewResult.reviewAnswer}</Badge>}
                  {review.reviewStatus && <Badge tone="neutral">{review.reviewStatus}</Badge>}
                  {review.levelName && <span className="muted">level {review.levelName}</span>}
                  {review.reviewResult?.rejectLabels?.length ? <span className="muted">{review.reviewResult.rejectLabels.join(', ')}</span> : null}
                </span>
              ) : null,
            ],
          ]}
        />
        <KV
          rows={[
            ['Name', [info.firstName, info.lastName].filter(Boolean).join(' ') || info.companyInfo?.companyName],
            ['Name (Latin)', [info.firstNameEn, info.lastNameEn].filter(Boolean).join(' ')],
            ['dob', info.dob],
            ['placeOfBirth', info.placeOfBirthEn ?? info.placeOfBirth],
            ['country / nationality', [info.country && `${info.country} (${countryName(info.country)})`, info.nationality].filter(Boolean).join(' / ')],
            ['email / phone', [a.email, a.phone].filter(Boolean).join(' / ')],
            ['address', addr ? addr.formattedAddress ?? [addr.street, addr.town, addr.postCode, addr.country].filter(Boolean).join(', ') : null],
            ['companyInfo', info.companyInfo ? `${info.companyInfo.companyName ?? ''} ${info.companyInfo.registrationNumber ?? ''} ${info.companyInfo.country ?? ''}`.trim() : null],
          ]}
        />
      </Grid>
      <JsonView value={a} title="Raw applicant JSON" />
    </Card>
  )
}

function pmOf(action: ApplicantAction): PaymentMethod | undefined {
  return action.paymentMethod ?? (action.type === 'paymentMethod' ? (action as unknown as PaymentMethod) : undefined)
}

function PaymentMethods({ applicant }: { applicant: Applicant }) {
  const nav = useNav()
  const [actions, setActions] = useState<ApplicantAction[] | null>(null)
  const [total, setTotal] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await listApplicantActions(applicant.id, 100, 0)
      setActions(res.list?.items ?? [])
      setTotal(res.list?.totalItems ?? null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }, [applicant.id])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const pms = useMemo(() => (actions ?? []).filter((x) => pmOf(x)), [actions])

  return (
    <Card
      title="Payment methods"
      subtitle={`GET /resources/applicantActions/-;applicantId=${applicant.id}?limit=100&offset=0 — payment methods live on applicant actions; there is no dedicated list or delete endpoint (remove them in the dashboard).`}
      actions={
        <Button type="button" onClick={() => void refresh()} loading={busy}>
          Refresh
        </Button>
      }
    >
      {error && <Alert kind="bad">{error}</Alert>}
      {actions && (
        <>
          {pms.length === 0 ? (
            <p className="muted">
              No payment-method actions on this applicant ({actions.length} action{actions.length === 1 ? '' : 's'} total{total != null && total > actions.length ? `, ${total} overall — only the first 100 are inspected` : ''}).
            </p>
          ) : (
            <table className="table compact">
              <thead>
                <tr>
                  <th>created</th>
                  <th>type</th>
                  <th>account identifier</th>
                  <th>asset</th>
                  <th>memo</th>
                  <th>holder</th>
                  <th>review</th>
                  <th>ids</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pms.map((act) => {
                  const pm = pmOf(act)!
                  const d: PaymentMethodData = pm.data ?? { type: act.type ?? '' }
                  const rv = (pm.review ?? act.review) as { reviewStatus?: string; reviewResult?: { reviewAnswer?: string } } | undefined
                  const isCrypto = d.type === 'cryptoWallet'
                  return (
                    <tr key={act.id}>
                      <td className="muted small">{formatLocal(pm.createdAt ?? act.createdAt)}</td>
                      <td>
                        <Badge tone={isCrypto ? 'info' : 'neutral'}>{d.type ?? act.type}</Badge>
                        {d.subType && <span className="muted small"> {d.subType}</span>}
                      </td>
                      <td className="mono small">
                        {d.accountIdentifier ?? <span className="muted">hash only</span>}
                        {d.accountIdentifierHash && <div className="muted tiny">{d.accountIdentifierHash}</div>}
                      </td>
                      <td className="mono small">
                        {d.currencyCode}
                        {d.cryptoChain ? `/${d.cryptoChain}` : ''}
                      </td>
                      <td className="mono small">{d.memo}</td>
                      <td className="small">{d.fullName}</td>
                      <td>
                        <span className="row wrap tiny-gap">
                          {rv?.reviewResult?.reviewAnswer && <Badge tone={REVIEW_ANSWER_TONE[rv.reviewResult.reviewAnswer] ?? 'neutral'}>{rv.reviewResult.reviewAnswer}</Badge>}
                          {rv?.reviewStatus && <Badge tone="neutral">{rv.reviewStatus}</Badge>}
                        </span>
                      </td>
                      <td className="mono tiny">
                        action {act.id}
                        {pm.id && pm.id !== act.id && <div>pm {pm.id}</div>}
                        {pm.externalId && <div>ext {pm.externalId}</div>}
                      </td>
                      <td>
                        {isCrypto && d.accountIdentifier && (
                          <span className="row tiny-gap">
                            <Button type="button" variant="ghost" onClick={() => nav.navigate('before', { applicantId: applicant.id, applicantExternalUserId: applicant.externalUserId, applicantWallet: d.accountIdentifier, applicantWalletCurrency: d.currencyCode, applicantWalletChain: d.cryptoChain })}>
                              withdraw
                            </Button>
                            <Button type="button" variant="ghost" onClick={() => nav.navigate('after', { applicantId: applicant.id, applicantExternalUserId: applicant.externalUserId, applicantWallet: d.accountIdentifier, applicantWalletCurrency: d.currencyCode, applicantWalletChain: d.cryptoChain })}>
                              deposit
                            </Button>
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          <Collapsible title={`All applicant actions (${actions.length})`}>
            <JsonView value={actions} title="Actions JSON" defaultOpen />
          </Collapsible>
        </>
      )}

      <AddPaymentMethod applicant={applicant} onAdded={() => void refresh()} />
    </Card>
  )
}

function AddPaymentMethod({ applicant, onAdded }: { applicant: Applicant; onAdded: () => void }) {
  const [type, setType] = useState<string>('cryptoWallet')
  const [externalId, setExternalId] = useState('')
  const [accountIdentifier, setAccountIdentifier] = useState('')
  const [accountIdentifierHash, setAccountIdentifierHash] = useState('')
  const [fullName, setFullName] = useState('')
  const [memo, setMemo] = useState('')
  const [subType, setSubType] = useState('')
  const [validUntil, setValidUntil] = useState('')
  const [asset, setAsset] = useState<AssetValue>({ ...EMPTY_ASSET })
  const [instName, setInstName] = useState('')
  const [instCode, setInstCode] = useState('')
  const [instCountry, setInstCountry] = useState('')
  const [issuerType, setIssuerType] = useState('')
  const [issuerApplicantId, setIssuerApplicantId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ pm: PaymentMethod; path: string } | null>(null)

  const isCrypto = type === 'cryptoWallet'
  const body: AddPaymentMethodRequest = useMemo(
    () =>
      prune({
        externalId: externalId || undefined,
        data: {
          type,
          subType: !isCrypto ? subType || undefined : undefined,
          accountIdentifier: accountIdentifier || undefined,
          accountIdentifierHash: accountIdentifierHash || undefined,
          fullName: fullName || undefined,
          validUntil: type === 'bankCard' ? validUntil || undefined : undefined,
          currencyCode: isCrypto ? asset.currencyCode || undefined : undefined,
          cryptoChain: isCrypto ? asset.cryptoChain || undefined : undefined,
          memo: isCrypto ? memo || undefined : undefined,
        },
        institutionInfo: {
          name: instName || undefined,
          code: instCode || undefined,
          address: instCountry ? { country: instCountry } : undefined,
          issuer: issuerType ? { type: issuerType as 'license' | 'applicant', applicantId: issuerType === 'applicant' ? issuerApplicantId || undefined : undefined } : undefined,
        },
      }) as AddPaymentMethodRequest,
    [externalId, type, isCrypto, subType, accountIdentifier, accountIdentifierHash, fullName, validUntil, asset, memo, instName, instCode, instCountry, issuerType, issuerApplicantId],
  )

  const ready = Boolean(accountIdentifier || accountIdentifierHash)

  const submit = async () => {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const r = await addApplicantPaymentMethod(applicant.id, body)
      setResult({ pm: r.result, path: r.path })
      onAdded()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="subcard">
      <h4>Add payment method</h4>
      <p className="hint">
        <Mono>POST /resources/api/applicants/{applicant.id}/payments</Mono> (falls back to <Mono>/resources/applicants/…/payments</Mono> on 404 — the docs and the OpenAPI schema disagree). Needs the <strong>Change applicant's personal data</strong> permission. For <Mono>cryptoWallet</Mono>, send the address, its SHA-256 (base64), or both to verify your hashing.
      </p>
      <Grid cols={4}>
        <Field label="data.type" required hint={PM_TYPES.find((t) => t.value === type)?.hint}>
          <Select options={PM_TYPES} value={type} onChange={(e) => setType(e.target.value)} />
        </Field>
        <Field label="externalId" hint="Your id for this payment method">
          <TextInput mono value={externalId} onChange={(e) => setExternalId(e.target.value)} placeholder="wallet-btc-user-001" />
        </Field>
        <Field label="accountIdentifier" required={!accountIdentifierHash} hint={isCrypto ? 'Wallet address (case-sensitive)' : type === 'bankAccount' ? 'IBAN / account number' : type === 'bankCard' ? 'e.g. 12345678*4321' : 'Account id'}>
          <TextInput mono value={accountIdentifier} onChange={(e) => setAccountIdentifier(e.target.value.trim())} />
        </Field>
        <Field label="accountIdentifierHash" hint="SHA-256 base64; optional">
          <div className="row">
            <TextInput mono value={accountIdentifierHash} onChange={(e) => setAccountIdentifierHash(e.target.value.trim())} />
            <Button type="button" variant="ghost" disabled={!accountIdentifier} onClick={async () => setAccountIdentifierHash((await sha256(accountIdentifier)).base64)} title="Compute from accountIdentifier">
              hash
            </Button>
          </div>
        </Field>
      </Grid>
      {isCrypto ? (
        <>
          <AssetPicker value={asset} onChange={setAsset} showContract={false} />
          <Grid cols={2}>
            <Field label="memo" hint="Destination tag for XRP / XLM / TON…">
              <TextInput mono value={memo} onChange={(e) => setMemo(e.target.value)} />
            </Field>
            <Field label="fullName (holder)">
              <TextInput value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </Field>
          </Grid>
        </>
      ) : (
        <Grid cols={3}>
          <Field label="fullName (holder)">
            <TextInput value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field label="subType" hint="e.g. PayPal for eWallet, or your domain-specific type">
            <TextInput value={subType} onChange={(e) => setSubType(e.target.value)} />
          </Field>
          {type === 'bankCard' && (
            <Field label="validUntil" hint="yyyy-MM-dd">
              <TextInput type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
            </Field>
          )}
        </Grid>
      )}
      <Collapsible title="institutionInfo (bank / issuer)">
        <Grid cols={4}>
          <Field label="name" hint="e.g. Deutsche Bank">
            <TextInput value={instName} onChange={(e) => setInstName(e.target.value)} />
          </Field>
          <Field label="code" hint="e.g. BIC">
            <TextInput mono value={instCode} onChange={(e) => setInstCode(e.target.value)} />
          </Field>
          <Field label="address.country">
            <CountryInput value={instCountry} onChange={setInstCountry} />
          </Field>
          <Field label="issuer.type">
            <Select options={ISSUER_TYPES} value={issuerType} onChange={(e) => setIssuerType(e.target.value)} />
          </Field>
        </Grid>
        {issuerType === 'applicant' && (
          <Field label="issuer.applicantId" hint="The applicant (KYC or KYB) who issued the payment method">
            <TextInput mono value={issuerApplicantId} onChange={(e) => setIssuerApplicantId(e.target.value.trim())} />
          </Field>
        )}
      </Collapsible>
      <JsonView value={body} title="Request body preview" />
      <div className="row">
        <Button type="button" variant="primary" disabled={!ready} loading={busy} onClick={submit}>
          Add payment method
        </Button>
      </div>
      {error && <Alert kind="bad">{error}</Alert>}
      {result && (
        <Alert kind="ok" title={`Payment method registered${result.pm.id ? ` — id ${result.pm.id}` : ''}`}>
          <span className="muted small">
            via <Mono>{result.path}</Mono>
          </span>
          <JsonView value={result.pm} title="Response" />
        </Alert>
      )}
    </div>
  )
}
