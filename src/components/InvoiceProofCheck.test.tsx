// Flow contract: after verifying the exact selected original, show its clinic balance and reimbursement separately. A fresh lookup clears balances when access is withdrawn.
import {fireEvent, render, screen, within} from '@testing-library/react'
import {afterEach, expect, it, vi} from 'vitest'
import {InvoiceProofCheck} from './InvoiceProofCheck'

afterEach(() => vi.unstubAllGlobals())

it('looks up settlement only for the verified original and clears the balances on denial', async () => {
  const artifactId = 'protected-original'
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({status: 'verified', issuerReference: 'org:clinic', invoiceReference: 'invoice:vet-129',
      verifiedOriginals: 2, fulfillmentOriginals: 0}))
    .mockResolvedValueOnce(Response.json({invoiceReference: 'invoice:vet-129', currency: 'USD', mode: 'owner-reimbursement',
      invoiceBalanceMinor: 0, ownerReimbursementBalanceMinor: 8000}))
    .mockResolvedValueOnce(new Response(null, {status: 404}))
  vi.stubGlobal('fetch', fetch)
  render(<InvoiceProofCheck artifactId={artifactId}/>)
  expect(screen.queryByRole('button', {name: 'View payment status'})).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: 'Check issuer proof'}))
  const action = await screen.findByRole('button', {name: 'View payment status'})
  fireEvent.click(action)
  const summary = await screen.findByRole('region', {name: 'Payment status'})
  expect(within(summary).getByText('Clinic balance').nextElementSibling?.textContent).toContain('0.00')
  expect(within(summary).getByText('Reimbursement balance').nextElementSibling?.textContent).toContain('80.00')
  expect(fetch).toHaveBeenNthCalledWith(2, '/api/documents/intake?settlementFor=' + artifactId, {cache: 'no-store'})
  fireEvent.click(action)
  expect(screen.queryByRole('region', {name: 'Payment status'})).toBeNull()
  await screen.findByText('Payment status is unavailable.')
})
