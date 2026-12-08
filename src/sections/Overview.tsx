import { useState } from 'react'
import { ApiError, errorMessage } from '../api/client'
import { attributeWallet, getCurrencies, getWalletAddressRecord, listVasps } from '../api/sumsub'
import { useConfig, useNav, useRefData } from '../state/AppContext'
import { Alert, Badge, Button, Card, ExternalLink, Grid, KV, Mono } from '../components/ui'

type CheckState = { state: 'idle' | 'running' | 'ok' | 'warn' | 'bad'; detail?: string }

export function Overview() {
  const { config, configError, reloadConfig } = useConfig()
  const ref = useRefData()
  const nav = useNav()
  const [checks, setChecks] = useState<Record<string, CheckState>>({})

  const setCheck = (k: string, v: CheckState) => setChecks((c) => ({ ...c, [k]: v }))

  const runPreflight = async () => {
    setChecks({ auth: { state: 'running' }, vasps: { state: 'running' }, wab: { state: 'running' }, attribution: { state: 'running' } })
    // 1. Signature + token
    try {
      const fiat = await getCurrencies('fiat')
      setCheck('auth', { state: 'ok', detail: `Signature accepted — ${fiat.length} fiat currencies returned.` })
    } catch (e) {
      setCheck('auth', { state: 'bad', detail: `${errorMessage(e)} — check SUMSUB_APP_TOKEN / SUMSUB_SECRET_KEY and your clock.` })
      setCheck('vasps', { state: 'idle' })
      setCheck('wab', { state: 'idle' })
      setCheck('attribution', { state: 'idle' })
      return
    }
    // 2. Travel Rule entitlement via the directory
    try {
      const res = await listVasps({ limit: 1, topLevelOnly: true })
      setCheck('vasps', { state: 'ok', detail: `Travel Rule enabled — directory has ${res.list?.totalItems ?? '?'} top-level VASPs.` })
    } catch (e) {
      const st = e instanceof ApiError ? e.status : 0
      setCheck('vasps', { state: st === 403 ? 'bad' : 'warn', detail: `${errorMessage(e)}${st === 403 ? ' — Travel Rule not enabled on this account, or token lacks "View TM transactions".' : ''}` })
    }
    // 3. WAB read permission (a 404 for an unknown value still proves the permission)
    try {
      await getWalletAddressRecord('preflight-nonexistent-address')
      setCheck('wab', { state: 'ok', detail: 'Wallet Address Book read permission OK.' })
    } catch (e) {
      const st = e instanceof ApiError ? e.status : 0
      if (st === 404 || st === 400) setCheck('wab', { state: 'ok', detail: `WAB endpoint reachable (${st} for a dummy value is expected).` })
      else setCheck('wab', { state: st === 403 ? 'bad' : 'warn', detail: `${errorMessage(e)}${st === 403 ? ' — token needs "Manage TM transactions – Decisions".' : ''}` })
    }
    // 4. Standalone attribution feature
    try {
      const r = await attributeWallet({ walletAddress: '0x0000000000000000000000000000000000000000', cryptoChain: 'ETH', currencyCode: 'ETH' })
      setCheck('attribution', { state: 'ok', detail: `Standalone Wallet Attribution enabled (dummy lookup → found=${r.found}).` })
    } catch (e) {
      const st = e instanceof ApiError ? e.status : 0
      setCheck('attribution', { state: st === 403 ? 'warn' : 'warn', detail: `${errorMessage(e)}${st === 403 ? ' — Standalone Wallet Attribution is not enabled for this account; ask your CSM.' : ''}` })
    }
  }

  const tone = (s?: CheckState) => (s?.state === 'ok' ? 'ok' : s?.state === 'bad' ? 'bad' : s?.state === 'warn' ? 'warn' : 'neutral')

  return (
    <div className="stack">
      <Card title="Connection" subtitle="Secrets live in the Vite dev server (.env). The browser only ever talks to /api/sumsub, which signs and forwards." actions={<Button type="button" onClick={reloadConfig}>Reload</Button>}>
        {configError && <Alert kind="bad">{configError}</Alert>}
        {config && (
          <KV
            rows={[
              ['Configured', config.configured ? <Badge tone="ok">yes</Badge> : <Badge tone="bad">no — copy .env.example to .env and restart</Badge>],
              ['Mode', config.sandbox ? <Badge tone="ok">sandbox (sbx: token)</Badge> : <Badge tone={config.prodAllowed ? 'bad' : 'warn'}>{config.prodAllowed ? 'PRODUCTION — allowed by SUMSUB_ALLOW_PROD' : 'non-sandbox token — refused'}</Badge>],
              ['Token', config.tokenPreview ? <Mono>{config.tokenPreview}</Mono> : null],
              ['Base URL', <Mono>{config.baseUrl}</Mono>],
            ]}
          />
        )}
        {!config?.configured && (
          <Alert kind="info" title="Getting sandbox credentials">
            Dashboard in Sandbox mode → <strong>Connect Sumsub to your AI agent</strong> → <strong>Build &amp; configure</strong> → <strong>Generate token</strong>. Both values are shown once. Put them in <Mono>.env</Mono> as <Mono>SUMSUB_APP_TOKEN</Mono> / <Mono>SUMSUB_SECRET_KEY</Mono>.
          </Alert>
        )}
      </Card>

      <Card
        title="Preflight"
        subtitle="Checks the preconditions the Travel Rule integration depends on."
        actions={
          <Button type="button" variant="primary" onClick={runPreflight} disabled={!config?.configured} loading={Object.values(checks).some((c) => c.state === 'running')}>
            Run preflight
          </Button>
        }
      >
        <KV
          rows={[
            [
              <span>
                <Badge tone={tone(checks.auth)}>1</Badge> Signature &amp; token
              </span>,
              checks.auth?.detail ?? <span className="muted">GET /resources/kyt/currency?type=fiat</span>,
            ],
            [
              <span>
                <Badge tone={tone(checks.vasps)}>2</Badge> Travel Rule enabled
              </span>,
              checks.vasps?.detail ?? <span className="muted">GET /resources/vasps/-;hidden=false,$null;parentVaspId=$null</span>,
            ],
            [
              <span>
                <Badge tone={tone(checks.wab)}>3</Badge> WAB permission
              </span>,
              checks.wab?.detail ?? <span className="muted">GET /resources/api/tr/walletAddress?value=…</span>,
            ],
            [
              <span>
                <Badge tone={tone(checks.attribution)}>4</Badge> Standalone attribution
              </span>,
              checks.attribution?.detail ?? <span className="muted">POST /resources/api/wallet-attribution</span>,
            ],
          ]}
        />
        <p className="hint">
          Not testable from here: the organisation must be <strong>linked to a VASP</strong> (CSM does this; the WAB import returns 404 "not yet linked" otherwise), the import endpoint needs the <strong>admin</strong> role on the token, and a <strong>Travel Rule rule bundle</strong> must be installed and active for exchange outcomes to map to review answers.
        </p>
      </Card>

      <Card
        title="Reference data"
        subtitle="Dropdowns across the console are fed from GET /resources/kyt/currency. Cached 24h in localStorage."
        actions={
          <Button type="button" onClick={() => void ref.refresh()} loading={ref.loading} disabled={!config?.configured}>
            Refresh catalogue
          </Button>
        }
      >
        {ref.error && <Alert kind="bad">{ref.error}</Alert>}
        <Grid cols={4}>
          <div className="stat">
            <div className="stat-n">{ref.crypto.length.toLocaleString()}</div>
            <div className="muted">crypto assets</div>
          </div>
          <div className="stat">
            <div className="stat-n">{ref.chains.length}</div>
            <div className="muted">chains (distinct cryptoChain)</div>
          </div>
          <div className="stat">
            <div className="stat-n">{ref.fiat.length}</div>
            <div className="muted">fiat codes</div>
          </div>
          <div className="stat">
            <div className="stat-n small">{ref.loadedAt ? new Date(ref.loadedAt).toLocaleString() : '—'}</div>
            <div className="muted">loaded at</div>
          </div>
        </Grid>
        <p className="hint">
          A symbol is not an asset: USDT exists on a dozen chains. The identity is <Mono>(currencyCode, cryptoChain)</Mono>; an empty chain means the native coin. Ambiguous lookups resolve to <em>nothing</em>, not to a default.
        </p>
      </Card>

      <Card title="What's where">
        <ul className="guide">
          <li>
            <button className="linklike" onClick={() => nav.navigate('applicants')}>Applicants</button> — open an applicant by id or externalUserId, see their KYC profile, list and add payment methods (crypto wallets bound to the applicant answer incoming Travel Rule requests automatically).
          </li>
          <li>
            <button className="linklike" onClick={() => nav.navigate('wab')}>Wallet Address Book</button> — import your deposit <em>and</em> withdrawal addresses, look one up, delete it, or bind one to an applicant so incoming requests are answered automatically.
          </li>
          <li>
            <button className="linklike" onClick={() => nav.navigate('attribution')}>Wallet attribution</button> — ask Sumsub who owns an arbitrary address (WAB → analytics providers).
          </li>
          <li>
            <button className="linklike" onClick={() => nav.navigate('vasps')}>VASP directory</button> — browse / search VASPs, see protocols, responsiveness, registrations; find the Sandbox test VASP.
          </li>
          <li>
            <button className="linklike" onClick={() => nav.navigate('currencies')}>Currency catalogue</button> — check that a (currencyCode, cryptoChain, contract) triple resolves to exactly one asset, compare it with what a stored transaction sent, and copy a reply for Sumsub support.
          </li>
          <li>
            <button className="linklike" onClick={() => nav.navigate('before')}>Before on-chain settlement</button> — our user withdraws to a contact. Six use cases (own / third-party × unhosted / VASP picked / VASP via attribution), each presetting the form and stating the expected outcome. Then link the hash or cancel.
          </li>
          <li>
            <button className="linklike" onClick={() => nav.navigate('after')}>After on-chain settlement</button> — a deposit landed. Four use cases (unhosted own / unhosted other / responsive VASP that did not initiate / VASP without Travel Rule). Search first, then answer the existing exchange or create one with the hash.
          </li>
          <li>
            <button className="linklike" onClick={() => nav.navigate('incoming')}>Answering incoming requests</button> — another VASP asks about our user's wallet. Inbox of requests waiting on us, the two responses in order, and why unhosted deposits never show up here.
          </li>
          <li>
            <button className="linklike" onClick={() => nav.navigate('transactions')}>Transactions</button> — find anything in the sandbox and act on it.
          </li>
          <li>
            <button className="linklike" onClick={() => nav.navigate('raw')}>Raw API</button> — any signed call, for endpoints not covered above.
          </li>
        </ul>
        <div className="row wrap">
          <ExternalLink href="https://docs.sumsub.com/docs/travel-rule-data-exchange-flows">Data exchange flows</ExternalLink>
          <ExternalLink href="https://docs.sumsub.com/docs/statuses-lifecycle-and-outcomes">Statuses &amp; lifecycle</ExternalLink>
          <ExternalLink href="https://docs.sumsub.com/docs/test-data-exchanges-in-sandbox">Testing in Sandbox</ExternalLink>
          <ExternalLink href="https://docs.sumsub.com/docs/wallet-address-book">Wallet Address Book</ExternalLink>
          <ExternalLink href="https://docs.sumsub.com/docs/travel-rule-settings">Travel Rule settings</ExternalLink>
          <ExternalLink href="https://cockpit.sumsub.com/checkus/home?sbx=true">Sandbox dashboard</ExternalLink>
        </div>
      </Card>
    </div>
  )
}
