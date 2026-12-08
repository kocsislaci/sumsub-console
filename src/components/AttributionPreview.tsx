import { useState } from 'react'
import { errorMessage } from '../api/client'
import { attributeWallet } from '../api/sumsub'
import type { WalletAttributionResult } from '../api/types'
import { RISK_TAGS } from '../data/enums'
import type { AssetValue } from './AssetPicker'
import { Alert, Badge, Button } from './ui'

/**
 * "What will Sumsub find for this address?" — runs the standalone attribution lookup so the
 * outcome of a scenario can be predicted before the exchange is created.
 */
export function AttributionPreview({ address, asset, expectNotFound, onUseVasp }: { address: string; asset?: AssetValue; expectNotFound?: boolean; onUseVasp?: (vaspId: string, name: string) => void }) {
  const [state, setState] = useState<{ loading: boolean; result?: WalletAttributionResult; error?: string }>({ loading: false })

  const run = async () => {
    setState({ loading: true })
    try {
      const result = await attributeWallet({
        walletAddress: address.trim(),
        cryptoChain: asset?.cryptoChain || undefined,
        currencyCode: asset?.currencyCode || undefined,
        contractAddress: asset?.contractAddress || undefined,
      })
      setState({ loading: false, result })
    } catch (e) {
      setState({ loading: false, error: errorMessage(e) })
    }
  }

  return (
    <div className="stack tiny-gap">
      <div className="row">
        <Button type="button" variant="ghost" onClick={run} loading={state.loading} disabled={!address.trim()}>
          Attribute this address
        </Button>
        <span className="hint">
          POST /resources/api/wallet-attribution — predicts what Sumsub will find{asset?.currencyCode ? ` for ${asset.currencyCode}${asset.cryptoChain ? ` on ${asset.cryptoChain}` : ''}` : ''}.
          {expectNotFound ? ' For this scenario it should come back not found.' : ''}
        </span>
      </div>
      {state.error && <Alert kind="bad">{state.error}</Alert>}
      {state.result && !state.result.found && (
        <Alert kind={expectNotFound ? 'ok' : 'warn'} title="Not attributed">
          {expectNotFound ? 'As expected for an unhosted wallet: no VASP is known for this address.' : 'No VASP found. Expect counterpartyVaspNotFound (unhosted-wallet path) unless you pick the VASP explicitly.'}
        </Alert>
      )}
      {state.result?.found && (
        <Alert kind={expectNotFound ? 'warn' : 'ok'} title={`Attributed to ${state.result.name ?? state.result.vaspId ?? 'an entity'}`}>
          <div className="row wrap">
            <Badge tone="info">source: {state.result.source}</Badge>
            {state.result.type && <Badge tone="neutral">{state.result.type}</Badge>}
            {(state.result.riskTags ?? []).map((t) => (
              <Badge key={t} tone="bad" title={RISK_TAGS[t]}>
                {t}
              </Badge>
            ))}
            {expectNotFound && <span className="muted">This contradicts the scenario — the wallet looks hosted. Switch to a VASP scenario.</span>}
            {state.result.vaspId && onUseVasp && (
              <Button type="button" onClick={() => onUseVasp(state.result!.vaspId!, state.result!.name ?? state.result!.vaspId!)}>
                Use this VASP
              </Button>
            )}
          </div>
        </Alert>
      )}
    </div>
  )
}
