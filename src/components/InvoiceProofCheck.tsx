'use client'

import {useState} from 'react'

type ProofStatus = {status: 'no-proof' | 'unavailable' | 'verification-failed'} | Readonly<{
  status: 'verified'
  issuerReference: string
  invoiceReference: string
  verifiedOriginals: number
  fulfillmentOriginals: number
  acceptedFulfillmentOriginals?: number
  offlineExportAvailable?: true
  verifiedOriginalAvailable?: true
  checkoutReceiptAvailable?: true
  manifestVersion?: string
}>

type SettlementSummary = Readonly<{
  invoiceReference: string
  currency: string
  mode: 'direct-payment' | 'owner-reimbursement'
  invoiceBalanceMinor: number
  ownerReimbursementBalanceMinor: number
}>

function formatBalance(currency: string, amountMinor: number) {
  const format = new Intl.NumberFormat(undefined, {style: 'currency', currency, currencyDisplay: 'code'})
  return format.format(amountMinor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2))
}

const statuses = {
  'no-proof': 'No issuer proof is registered for this original.',
  unavailable: 'Issuer verification is unavailable.',
  'verification-failed': 'The invoice evidence did not meet verification requirements.',
}

export function InvoiceProofCheck({artifactId}: {artifactId: string}) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ProofStatus>()
  const [settlement, setSettlement] = useState<SettlementSummary>()
  const [settlementStatus, setSettlementStatus] = useState<'loading' | 'unavailable'>()
  async function checkProof() {
    setSettlement(undefined)
    setSettlementStatus(undefined)
    setBusy(true)
    setResult(undefined)
    try {
      const response = await fetch('/api/documents/intake?verifyFor=' + encodeURIComponent(artifactId), {cache: 'no-store'})
      setResult(response.ok ? await response.json() as ProofStatus : {status: 'unavailable'})
    } catch {
      setResult({status: 'unavailable'})
    } finally {
      setBusy(false)
    }
  }

  async function checkSettlement() {
    if (result?.status !== 'verified') return
    setSettlement(undefined)
    setSettlementStatus('loading')
    try {
      const response = await fetch('/api/documents/intake?settlementFor=' + encodeURIComponent(artifactId), {cache: 'no-store'})
      if (!response.ok) throw new Error('Settlement unavailable.')
      const value = await response.json() as SettlementSummary
      if (value.invoiceReference !== result.invoiceReference) throw new Error('Unexpected invoice settlement.')
      setSettlement(value)
      setSettlementStatus(undefined)
    } catch {
      setSettlementStatus('unavailable')
    }
  }

  const offlineVersion = result?.status === 'verified' && result.verifiedOriginalAvailable ? result.manifestVersion : undefined
  const offlineHref = '/api/documents/intake?offlineFor=' + encodeURIComponent(artifactId)
    + (offlineVersion ? '&version=' + encodeURIComponent(offlineVersion) : '')
  const annexHref = offlineHref + '&format=proof-annex'

  return <>
    <button type="button" disabled={busy || settlementStatus === 'loading'} onClick={() => void checkProof()}>Check issuer proof</button>
    {busy ? <p role="status">Checking the issuer signature and originals…</p> : null}
    {result?.status === 'verified' ? <section aria-label="Issuer proof result">
      <p role="status">Issuer signature verified.</p>
      <dl>
        <div><dt>Issuer</dt><dd>{result.issuerReference}</dd></div>
        <div><dt>Invoice</dt><dd>{result.invoiceReference}</dd></div>
        <div><dt>Evidence</dt><dd>{result.verifiedOriginals} exact originals</dd><dd>{result.fulfillmentOriginals} fulfillment originals</dd></div>
      </dl>
      {result.checkoutReceiptAvailable && result.manifestVersion && <p>
        <a href={'/api/documents/intake?' + new URLSearchParams({checkoutReceiptFor: artifactId, version: result.manifestVersion})}
          download="checkout-receipt.json">Download payment receipt</a>
      </p>}
      {result.verifiedOriginalAvailable && result.manifestVersion && <p>
        <a href={'/api/documents/intake?' + new URLSearchParams({verifiedOriginalFor: artifactId, version: result.manifestVersion})}
          download>Download verified original</a>
      </p>}
      <button type="button" disabled={settlementStatus === 'loading'} onClick={() => void checkSettlement()}>
        View payment status
      </button>
      {settlementStatus === 'loading' && <p role="status">Checking payment status…</p>}
      {settlementStatus === 'unavailable' && <p role="status">Payment status is unavailable.</p>}
      {settlement && <section aria-label="Payment status">
        <dl>
          <div><dt>Clinic balance</dt><dd>{formatBalance(settlement.currency, settlement.invoiceBalanceMinor)}</dd></div>
          {settlement.mode === 'owner-reimbursement' && <div>
            <dt>Reimbursement balance</dt><dd>{formatBalance(settlement.currency, settlement.ownerReimbursementBalanceMinor)}</dd>
          </div>}
        </dl>
      </section>}
      {result.acceptedFulfillmentOriginals
        ? <p role="status">Recipient acceptance verified for {result.acceptedFulfillmentOriginals} fulfillment record{result.acceptedFulfillmentOriginals === 1 ? '' : 's'}.</p>
        : <p>Fulfillment documents can require separate acceptance signatures.</p>}
      {result.offlineExportAvailable && <ul>
        <li><a href={offlineHref}
          download="invoice-offline.json">Download offline package</a></li>
        <li><a href={annexHref} download="invoice-signature-annex.pdf">Download printable signature annex (A4 PDF)</a></li>
        <li><a href={annexHref + '&paper=letter'} download="invoice-signature-annex.pdf">Download printable signature annex (US Letter PDF)</a></li>
      </ul>}
    </section> : result ? <p role="status">{statuses[result.status]}</p> : null}
  </>
}
