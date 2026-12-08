import { useMemo, useState } from 'react'
import type { ExchangeFormState } from '../model/exchange'
import { deleteContact, emptyPerson, loadContacts, upsertContact, type Contact } from '../model/contacts'
import { findScenario, scenarioForContact, type ExchangeGroup, type Hosting } from '../model/scenarios'
import { randomId } from '../util/format'
import { Badge, Button, Collapsible, Field, Mono, TextInput } from './ui'

interface Props {
  group: Extract<ExchangeGroup, 'before' | 'after'>
  form: ExchangeFormState
  onApply: (next: ExchangeFormState, scenarioId: string) => void
}

/**
 * Local stand-in for our product's contacts. Picking a contact decides the scenario (owned ×
 * hosting) and fills the counterparty block; saving captures the current destination as a contact.
 */
export function ContactBook({ group, form, onApply }: Props) {
  const [contacts, setContacts] = useState<Contact[]>(() => loadContacts())
  const [label, setLabel] = useState('')
  const [onlyThisUser, setOnlyThisUser] = useState(true)
  const owner = form.applicant.externalUserId.trim()

  const shown = useMemo(() => (onlyThisUser && owner ? contacts.filter((c) => !c.ownerExternalUserId || c.ownerExternalUserId === owner) : contacts), [contacts, onlyThisUser, owner])

  const saveCurrent = () => {
    const sc = findScenario(form.scenarioId)
    const hosting: Exclude<Hosting, 'n/a'> = sc && sc.hosting !== 'n/a' ? sc.hosting : form.counterparty.institution.internalId ? 'vaspKnown' : form.counterparty.paymentMethod.type === 'unhostedWallet' ? 'unhosted' : 'vaspUnknown'
    const c: Contact = {
      id: randomId(6),
      ownerExternalUserId: owner,
      label: label.trim() || `${form.counterparty.paymentMethod.accountId.slice(0, 10)}…`,
      address: form.counterparty.paymentMethod.accountId,
      memo: form.counterparty.paymentMethod.memo,
      currencyCode: form.asset.currencyCode,
      cryptoChain: form.asset.cryptoChain,
      owned: form.mirrorCounterparty,
      hosting,
      vaspId: form.counterparty.institution.internalId,
      vaspName: form.counterparty.institution.name,
      person: form.mirrorCounterparty
        ? emptyPerson()
        : { type: form.counterparty.type, firstNameEn: form.counterparty.firstNameEn, lastNameEn: form.counterparty.lastNameEn, fullName: form.counterparty.fullName, externalUserId: form.counterparty.externalUserId },
      createdAt: Date.now(),
    }
    upsertContact(c)
    setContacts(loadContacts())
    setLabel('')
  }

  const apply = (c: Contact) => {
    const scenarioId = scenarioForContact(c.owned, c.hosting, group)
    const next: ExchangeFormState = {
      ...form,
      scenarioId,
      mirrorCounterparty: c.owned,
      asset: c.currencyCode ? { currencyCode: c.currencyCode, cryptoChain: c.cryptoChain, contractAddress: '' } : form.asset,
      counterparty: {
        ...form.counterparty,
        type: c.owned ? form.counterparty.type : c.person.type,
        externalUserId: c.owned ? '' : c.person.externalUserId,
        firstNameEn: c.owned ? '' : c.person.firstNameEn,
        lastNameEn: c.owned ? '' : c.person.lastNameEn,
        fullName: c.owned ? '' : c.person.fullName,
        paymentMethod: { ...form.counterparty.paymentMethod, type: c.hosting === 'unhosted' ? 'unhostedWallet' : 'crypto', accountId: c.address, memo: c.memo },
        institution: c.hosting === 'vaspKnown' || c.hosting === 'vaspNoTravelRule' ? { internalId: c.vaspId, name: c.vaspName } : { internalId: '', name: '' },
      },
    }
    onApply(next, scenarioId)
  }

  return (
    <Collapsible title={`Contacts (${shown.length}) — our product's address book, local to this browser`}>
      <p className="hint">
        In the app a withdrawal can only go to a saved contact. Today contacts are owned + unhosted; the Travel Rule change adds an owned/not-owned flag and an optional VASP from the Sumsub directory. Picking a contact here selects the matching scenario and fills the {group === 'before' ? 'destination' : 'origin'}.
      </p>
      <div className="row wrap">
        <label className="checkbox">
          <input type="checkbox" checked={onlyThisUser} onChange={(e) => setOnlyThisUser(e.target.checked)} /> <span>only contacts of applicant {owner ? <Mono>{owner}</Mono> : '(set externalUserId first)'}</span>
        </label>
      </div>
      {shown.length > 0 && (
        <table className="table compact">
          <thead>
            <tr>
              <th>label</th>
              <th>address</th>
              <th>asset</th>
              <th>owned</th>
              <th>hosting</th>
              <th>VASP</th>
              <th>beneficiary</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.id}>
                <td>
                  <strong>{c.label}</strong>
                  {c.ownerExternalUserId && <div className="muted tiny mono">{c.ownerExternalUserId}</div>}
                </td>
                <td className="mono small">
                  {c.address}
                  {c.memo && <div className="muted tiny">memo {c.memo}</div>}
                </td>
                <td className="mono small">
                  {c.currencyCode}
                  {c.cryptoChain ? `/${c.cryptoChain}` : ''}
                </td>
                <td>{c.owned ? <Badge tone="info">own</Badge> : <Badge tone="neutral">third party</Badge>}</td>
                <td>
                  <Badge tone={c.hosting === 'unhosted' ? 'warn' : c.hosting === 'vaspNoTravelRule' ? 'bad' : 'ok'}>{c.hosting}</Badge>
                </td>
                <td className="small">{c.vaspName || c.vaspId || <span className="muted">—</span>}</td>
                <td className="small">{c.owned ? <span className="muted">same as user</span> : c.person.fullName || [c.person.firstNameEn, c.person.lastNameEn].filter(Boolean).join(' ') || <span className="muted">no name</span>}</td>
                <td>
                  <span className="row tiny-gap">
                    <Button type="button" variant="primary" onClick={() => apply(c)}>
                      Use
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label="Delete contact"
                      onClick={() => {
                        deleteContact(c.id)
                        setContacts(loadContacts())
                      }}
                    >
                      ×
                    </Button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Field label="Save the current counterparty as a contact" inline>
        <div className="row">
          <TextInput value={label} onChange={(e) => setLabel(e.target.value)} placeholder="label, e.g. Ledger / Kraken account" style={{ width: 260 }} />
          <Button type="button" disabled={!form.counterparty.paymentMethod.accountId.trim()} onClick={saveCurrent}>
            Save contact
          </Button>
          <span className="hint">captures address, asset, owned flag ({form.mirrorCounterparty ? 'own' : 'third party'}), hosting from the scenario, VASP and beneficiary name</span>
        </div>
      </Field>
    </Collapsible>
  )
}
