import { useState } from 'react'
import { RequestLogPanel } from './components/RequestLogPanel'
import { Alert, Badge } from './components/ui'
import { Applicants } from './sections/Applicants'
import { AfterSettlement } from './sections/AfterSettlement'
import { BeforeSettlement } from './sections/BeforeSettlement'
import { Currencies } from './sections/Currencies'
import { IncomingRequests } from './sections/IncomingRequests'
import { Overview } from './sections/Overview'
import { RawApi } from './sections/RawApi'
import { Transactions } from './sections/Transactions'
import { Vasps } from './sections/Vasps'
import { WalletAddressBook } from './sections/WalletAddressBook'
import { WalletAttribution } from './sections/WalletAttribution'
import { useConfig, useNav, type SectionId } from './state/AppContext'

const NAV: Array<{ id: SectionId; label: string; group?: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'applicants', label: 'Applicants & payment methods', group: 'Directory & data' },
  { id: 'wab', label: 'Wallet Address Book' },
  { id: 'attribution', label: 'Wallet attribution' },
  { id: 'vasps', label: 'VASP directory' },
  { id: 'currencies', label: 'Currency catalogue' },
  { id: 'before', label: 'Before on-chain settlement', group: 'Data exchange' },
  { id: 'after', label: 'After on-chain settlement' },
  { id: 'incoming', label: 'Answering incoming requests' },
  { id: 'transactions', label: 'Transactions', group: 'Tools' },
  { id: 'raw', label: 'Raw API' },
]

export default function App() {
  const { section, navigate } = useNav()
  const { config } = useConfig()
  const [logOpen, setLogOpen] = useState(false)

  return (
    <div className={`app ${logOpen ? 'log-open' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-title">Sumsub TR Console</div>
          <div className="brand-sub">
            {config ? (
              config.configured ? (
                config.sandbox ? (
                  <Badge tone="ok">sandbox</Badge>
                ) : config.prodAllowed ? (
                  <Badge tone="bad">PRODUCTION</Badge>
                ) : (
                  <Badge tone="warn">token refused</Badge>
                )
              ) : (
                <Badge tone="bad">not configured</Badge>
              )
            ) : (
              <Badge tone="neutral">…</Badge>
            )}
          </div>
        </div>
        <nav>
          {NAV.map((n) => (
            <div key={n.id}>
              {n.group && <div className="nav-group">{n.group}</div>}
              <button type="button" className={`nav-item ${section === n.id ? 'active' : ''}`} onClick={() => navigate(n.id)}>
                {n.label}
              </button>
            </div>
          ))}
        </nav>
        <div className="sidebar-foot muted small">
          Secrets stay in the dev server. Calls go through <code>/api/sumsub</code>.
        </div>
      </aside>

      <main className="content">
        {config && !config.configured && section !== 'overview' && (
          <Alert kind="bad" title="Not configured">
            Set <code>SUMSUB_APP_TOKEN</code> and <code>SUMSUB_SECRET_KEY</code> in <code>.env</code> and restart the dev server. See Overview.
          </Alert>
        )}
        {config && config.configured && !config.sandbox && config.prodAllowed && (
          <Alert kind="bad" title="Production token in use">
            Every write here hits real counterparties and real customer data.
          </Alert>
        )}
        {section === 'overview' && <Overview />}
        {section === 'applicants' && <Applicants />}
        {section === 'wab' && <WalletAddressBook />}
        {section === 'attribution' && <WalletAttribution />}
        {section === 'vasps' && <Vasps />}
        {section === 'currencies' && <Currencies />}
        {section === 'before' && <BeforeSettlement />}
        {section === 'after' && <AfterSettlement />}
        {section === 'incoming' && <IncomingRequests />}
        {section === 'transactions' && <Transactions />}
        {section === 'raw' && <RawApi />}
      </main>

      <RequestLogPanel open={logOpen} onToggle={() => setLogOpen((o) => !o)} />
    </div>
  )
}
