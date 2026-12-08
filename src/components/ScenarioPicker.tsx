import { GROUP_META, hostingLabel, scenariosFor, type ExchangeGroup, type Scenario } from '../model/scenarios'
import { useNav, type SectionId } from '../state/AppContext'
import { trStatusMeta } from '../data/enums'
import { Alert, Badge, Button, Card, Collapsible, Mono } from './ui'

const GROUP_SECTION: Record<ExchangeGroup, SectionId> = { before: 'before', after: 'after', incoming: 'incoming' }

export function ScenarioPicker({ group, value, onChange }: { group: ExchangeGroup; value: string; onChange: (id: string) => void }) {
  const list = scenariosFor(group)
  const meta = GROUP_META[group]
  return (
    <Card title={meta.title} subtitle={meta.summary}>
      <div className="scenario-grid">
        {list.map((s) => (
          <button key={s.id} type="button" className={`scenario ${value === s.id ? 'active' : ''} ${s.applicable ? '' : 'na'}`} onClick={() => onChange(s.id)} aria-pressed={value === s.id}>
            <div className="scenario-title">{s.title}</div>
            <div className="row wrap tiny-gap">
              <Badge tone={s.ownedByApplicant ? 'info' : 'neutral'}>{s.ownedByApplicant ? 'own wallet' : 'third party'}</Badge>
              {s.hosting !== 'n/a' && <Badge tone={s.hosting === 'unhosted' ? 'warn' : s.hosting === 'vaspNoTravelRule' ? 'bad' : 'ok'}>{s.hosting === 'unhosted' ? 'unhosted' : s.hosting === 'vaspKnown' ? 'VASP picked' : s.hosting === 'vaspUnknown' ? 'VASP via attribution' : 'VASP without TR'}</Badge>}
              {!s.applicable && <Badge tone="neutral">not applicable here</Badge>}
            </div>
            <div className="scenario-summary">{s.summary}</div>
          </button>
        ))}
      </div>
    </Card>
  )
}

export function ScenarioBrief({ scenario }: { scenario: Scenario }) {
  const nav = useNav()
  if (!scenario.applicable && scenario.redirect) {
    return (
      <Alert kind="info" title={`${scenario.title} — not an incoming request`}>
        <p>{scenario.redirect.reason}</p>
        {scenario.productNotes.map((n) => (
          <p key={n} className="muted">
            {n}
          </p>
        ))}
        <Button type="button" variant="primary" onClick={() => nav.navigate(GROUP_SECTION[scenario.redirect!.group], { scenarioId: scenario.redirect!.scenarioId })}>
          Open in “{GROUP_META[scenario.redirect.group].short}” →
        </Button>
      </Alert>
    )
  }
  return (
    <Collapsible title={`What to expect — ${scenario.title}`} defaultOpen>
      <div className="brief">
        <div>
          <h4>Counterparty setup</h4>
          <ul className="plain">
            <li>
              {scenario.ownedByApplicant ? 'Same person as the applicant — data mirrored from the applicant block.' : 'A different person — fill the beneficiary / originator data as known.'}
            </li>
            <li>{hostingLabel(scenario.hosting)}</li>
            <li>
              paymentMethod.type <Mono>{scenario.hosting === 'unhosted' ? 'unhostedWallet' : 'crypto'}</Mono>
              {scenario.hosting === 'vaspKnown' || scenario.hosting === 'vaspNoTravelRule' ? (
                <>
                  {' '}
                  + <Mono>institutionInfo.internalId</Mono>
                </>
              ) : (
                ', no institutionInfo'
              )}
            </li>
          </ul>
        </div>
        <div>
          <h4>Calls, in order</h4>
          <ol className="brief-list">
            {scenario.calls.map((c) => (
              <li key={c}>
                <Mono>{c}</Mono>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h4>Statuses to expect</h4>
          <ul className="plain">
            {scenario.expect.map((e) => {
              const first = e.status.split(/[ →/]/)[0]
              const meta = trStatusMeta(first)
              return (
                <li key={e.status} className="row wrap tiny-gap">
                  <Badge tone={meta.value === first ? meta.tone : 'neutral'}>{e.status}</Badge> <span className="muted">{e.when}</span>
                </li>
              )
            })}
          </ul>
        </div>
        <div>
          <h4>Verify</h4>
          <ul className="plain">
            {scenario.checks.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
        {scenario.productNotes.length > 0 && (
          <div>
            <h4>In our product</h4>
            <ul className="plain">
              {scenario.productNotes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}
        {scenario.sandbox.length > 0 && (
          <div>
            <h4>Sandbox</h4>
            <ul className="plain">
              {scenario.sandbox.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Collapsible>
  )
}
