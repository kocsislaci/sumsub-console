/**
 * A local stand-in for the integrating application's "contacts": the addresses a user may withdraw
 * to. Today contacts are owned + unhosted only; the Travel Rule work extends them with an
 * owned/not-owned flag and an optional VASP from the Sumsub directory. Stored in localStorage.
 */
import { loadStored, saveStored } from '../util/storage'
import type { Hosting } from './scenarios'

export interface ContactPerson {
  type: 'individual' | 'company'
  firstNameEn: string
  lastNameEn: string
  fullName: string
  externalUserId: string
}

export interface Contact {
  id: string
  /** Our user (externalUserId) who owns this contact entry. Empty = shared/test contact. */
  ownerExternalUserId: string
  label: string
  address: string
  memo: string
  currencyCode: string
  cryptoChain: string
  /** Does the wallet belong to our user themselves? */
  owned: boolean
  hosting: Exclude<Hosting, 'n/a'>
  vaspId: string
  vaspName: string
  /** Beneficiary data when not owned. */
  person: ContactPerson
  createdAt: number
}

const KEY = 'contacts:v1'

export function loadContacts(): Contact[] {
  return loadStored<Contact[]>(KEY, [])
}

export function upsertContact(c: Contact) {
  const list = loadContacts().filter((x) => x.id !== c.id)
  saveStored(KEY, [c, ...list].slice(0, 200))
}

export function deleteContact(id: string) {
  saveStored(KEY, loadContacts().filter((x) => x.id !== id))
}

export function emptyPerson(): ContactPerson {
  return { type: 'individual', firstNameEn: '', lastNameEn: '', fullName: '', externalUserId: '' }
}
