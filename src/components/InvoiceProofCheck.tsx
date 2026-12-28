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
}>

const statuses = {
  'no-proof': 'No issuer proof is registered for this original.',
  unavailable: 'Issuer verification is unavailable.',
  'verification-failed': 'The invoice evidence did not meet verification requirements.',
}

export function InvoiceProofCheck({artifactId}: {artifactId: string}) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ProofStatus>()
  async function checkProof() {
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

  const offlineHref = '/api/documents/intake?offlineFor=' + encodeURIComponent(artifactId)
  const annexHref = offlineHref + '&format=proof-annex'

  return <>
    <button type="button" disabled={busy} onClick={() => void checkProof()}>Check issuer proof</button>
    {busy ? <p role="status">Checking the issuer signature and originals…</p> : null}
    {result?.status === 'verified' ? <section aria-label="Issuer proof result">
      <p role="status">Issuer signature verified.</p>
      <dl>
        <div><dt>Issuer</dt><dd>{result.issuerReference}</dd></div>
        <div><dt>Invoice</dt><dd>{result.invoiceReference}</dd></div>
        <div><dt>Evidence</dt><dd>{result.verifiedOriginals} exact originals</dd><dd>{result.fulfillmentOriginals} fulfillment originals</dd></div>
      </dl>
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
