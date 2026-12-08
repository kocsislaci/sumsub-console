import { NAME_TYPES, PARTICIPANT_TYPES, PAYMENT_METHOD_TYPES, SANDBOX_UNCONFIRMED_OWNERSHIP_WALLET } from '../data/enums'
import type { ParticipantFormState } from '../model/exchange'
import type { AssetValue } from './AssetPicker'
import { AttributionPreview } from './AttributionPreview'
import { CountryInput } from './CountryInput'
import { VaspPicker } from './VaspPicker'
import { Collapsible, Field, Grid, Select, TextInput } from './ui'

interface Props {
  role: 'applicant' | 'counterparty'
  value: ParticipantFormState
  onChange: (v: ParticipantFormState) => void
  asset?: AssetValue
  walletHint?: string
  /** The wallet (payment method) is edited elsewhere — hide it here. */
  hideWallet?: boolean
  /** The VASP / attribution block is handled elsewhere — hide it here. */
  hideInstitution?: boolean
}

export function ParticipantForm({ role, value, onChange, asset, walletHint, hideWallet, hideInstitution }: Props) {
  const set = <K extends keyof ParticipantFormState>(k: K, v: ParticipantFormState[K]) => onChange({ ...value, [k]: v })
  const isCompany = value.type === 'company'
  const isCounterparty = role === 'counterparty'

  return (
    <div className="participant">
      <Grid cols={3}>
        <Field label="type" required>
          <Select options={PARTICIPANT_TYPES} value={value.type} onChange={(e) => set('type', e.target.value as 'individual' | 'company')} />
        </Field>
        <Field label="externalUserId" required={role === 'applicant'} hint={role === 'applicant' ? 'Your stable user id — must match the applicant' : 'Recommended; keep it consistent for aggregation rules'}>
          <TextInput mono value={value.externalUserId} onChange={(e) => set('externalUserId', e.target.value)} />
        </Field>
        {!hideWallet && (
          <Field label="paymentMethod.type" hint={PAYMENT_METHOD_TYPES.find((o) => o.value === value.paymentMethod.type)?.hint}>
            <Select options={PAYMENT_METHOD_TYPES} value={value.paymentMethod.type} onChange={(e) => set('paymentMethod', { ...value.paymentMethod, type: e.target.value })} />
          </Field>
        )}
      </Grid>

      {!hideWallet && (
      <Grid cols={2}>
        <Field
          label="paymentMethod.accountId (wallet address)"
          required
          hint={
            walletHint ??
            (isCounterparty ? (
              <>
                Sandbox: <button type="button" className="linklike" onClick={() => set('paymentMethod', { ...value.paymentMethod, accountId: SANDBOX_UNCONFIRMED_OWNERSHIP_WALLET })}>use the unconfirmedOwnership trigger wallet</button>
              </>
            ) : undefined)
          }
        >
          <TextInput mono value={value.paymentMethod.accountId} onChange={(e) => set('paymentMethod', { ...value.paymentMethod, accountId: e.target.value.trim() })} placeholder="bc1q… / 0x… / T…" />
        </Field>
        <Field label="paymentMethod.memo" hint="Destination tag / memo for XRP, XLM, TON… Required for omnibus wallets on those chains.">
          <TextInput mono value={value.paymentMethod.memo} onChange={(e) => set('paymentMethod', { ...value.paymentMethod, memo: e.target.value })} />
        </Field>
      </Grid>
      )}

      {isCounterparty && !hideInstitution && (
        <div className="subcard">
          <Field label="institutionInfo.internalId — counterparty VASP" hint="Picking the VASP skips attribution and is the single biggest lever on success rate. Leave empty to let Sumsub attribute the address.">
            <VaspPicker value={value.institution.internalId ? { id: value.institution.internalId, name: value.institution.name || value.institution.internalId } : null} onChange={(v) => set('institution', v ? { internalId: v.id, name: v.name } : { internalId: '', name: '' })} />
          </Field>
          <AttributionPreview address={value.paymentMethod.accountId} asset={asset} onUseVasp={(id, name) => set('institution', { internalId: id, name })} />
        </div>
      )}

      {!isCompany ? (
        <>
          <Grid cols={4}>
            <Field label="firstName">
              <TextInput value={value.firstName} onChange={(e) => set('firstName', e.target.value)} />
            </Field>
            <Field label="lastName">
              <TextInput value={value.lastName} onChange={(e) => set('lastName', e.target.value)} />
            </Field>
            <Field label="firstNameEn" hint="Latin-script; protocols require it">
              <TextInput value={value.firstNameEn} onChange={(e) => set('firstNameEn', e.target.value)} />
            </Field>
            <Field label="lastNameEn">
              <TextInput value={value.lastNameEn} onChange={(e) => set('lastNameEn', e.target.value)} />
            </Field>
          </Grid>
          <Grid cols={4}>
            <Field label="nameType">
              <Select options={NAME_TYPES} value={value.nameType} onChange={(e) => set('nameType', e.target.value)} />
            </Field>
            <Field label="fullName" hint="Alternative to first/last">
              <TextInput value={value.fullName} onChange={(e) => set('fullName', e.target.value)} />
            </Field>
            <Field label="dob" hint="YYYY-MM-DD">
              <TextInput mono type="date" value={value.dob} onChange={(e) => set('dob', e.target.value)} />
            </Field>
            <Field label="placeOfBirth">
              <TextInput value={value.placeOfBirth} onChange={(e) => set('placeOfBirth', e.target.value)} />
            </Field>
          </Grid>
        </>
      ) : (
        <>
          <Grid cols={3}>
            <Field label="fullName (legal name)" required>
              <TextInput value={value.fullName} onChange={(e) => set('fullName', e.target.value)} />
            </Field>
            <Field label="fullNameEn">
              <TextInput value={value.fullNameEn} onChange={(e) => set('fullNameEn', e.target.value)} />
            </Field>
            <Field label="registrationNumber">
              <TextInput mono value={value.registrationNumber} onChange={(e) => set('registrationNumber', e.target.value)} />
            </Field>
          </Grid>
          <Grid cols={4}>
            <Field label="leiCode">
              <TextInput mono value={value.leiCode} onChange={(e) => set('leiCode', e.target.value)} />
            </Field>
            <Field label="licenseNumber">
              <TextInput mono value={value.licenseNumber} onChange={(e) => set('licenseNumber', e.target.value)} />
            </Field>
            <Field label="ceo.firstNameEn" hint="CODE protocol requires CEO name for companies">
              <TextInput value={value.ceo.firstNameEn} onChange={(e) => set('ceo', { ...value.ceo, firstNameEn: e.target.value, firstName: value.ceo.firstName || e.target.value })} />
            </Field>
            <Field label="ceo.lastNameEn">
              <TextInput value={value.ceo.lastNameEn} onChange={(e) => set('ceo', { ...value.ceo, lastNameEn: e.target.value, lastName: value.ceo.lastName || e.target.value })} />
            </Field>
          </Grid>
        </>
      )}

      <Grid cols={3}>
        <Field label="address.country" hint="Alpha-3. Required for companies on CODE.">
          <CountryInput value={value.address.country} onChange={(v) => set('address', { ...value.address, country: v })} />
        </Field>
        <Field label="residenceCountry" hint="Alpha-3">
          <CountryInput value={value.residenceCountry} onChange={(v) => set('residenceCountry', v)} />
        </Field>
        <Field label="paymentMethod.issuingCountry" hint="Alpha-3">
          <CountryInput value={value.paymentMethod.issuingCountry} onChange={(v) => set('paymentMethod', { ...value.paymentMethod, issuingCountry: v })} />
        </Field>
      </Grid>

      <Collapsible title="More fields (contact, address details, own VASP)">
        <Grid cols={2}>
          <Field label="email">
            <TextInput type="email" value={value.email} onChange={(e) => set('email', e.target.value)} />
          </Field>
          <Field label="phone">
            <TextInput value={value.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
        </Grid>
        <Grid cols={4}>
          <Field label="address.town">
            <TextInput value={value.address.town} onChange={(e) => set('address', { ...value.address, town: e.target.value })} />
          </Field>
          <Field label="address.street">
            <TextInput value={value.address.street} onChange={(e) => set('address', { ...value.address, street: e.target.value })} />
          </Field>
          <Field label="address.postCode">
            <TextInput value={value.address.postCode} onChange={(e) => set('address', { ...value.address, postCode: e.target.value })} />
          </Field>
          <Field label="address.formattedAddress">
            <TextInput value={value.address.formattedAddress} onChange={(e) => set('address', { ...value.address, formattedAddress: e.target.value })} />
          </Field>
        </Grid>
        {!isCounterparty && !hideInstitution && (
          <Field label="institutionInfo.internalId — your own VASP (optional)" hint="Normally derived from your account; only set if Sumsub told you to.">
            <VaspPicker value={value.institution.internalId ? { id: value.institution.internalId, name: value.institution.name || value.institution.internalId } : null} onChange={(v) => set('institution', v ? { internalId: v.id, name: v.name } : { internalId: '', name: '' })} />
          </Field>
        )}
      </Collapsible>
    </div>
  )
}
