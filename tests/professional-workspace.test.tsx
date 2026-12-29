// Flow contract: Education booklet export submits only the credentials selected in the current session. A checkout receipt link appears only for a verified invoice with a receipt and includes its selected proof version.  an education professional opens only the authenticated issuer inbox, submits an exact addressed decision through the BFF and sees authoritative Gateway state after the BFF reload; the browser never supplies tenant or ledger authority. Education annex requests preserve the selected paper size and exact credentials.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ProfessionalWorkspace } from '../src/components/ProfessionalWorkspace'

const profile = {id: 'legal', brandName: 'Example Legal', organizationName: 'Example Legal LLP', contextLabel: 'Professional workspace', sector: 'legal-services' as const, sectorLabel: 'Legal services', accentColor: '#009BFA'}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.clear(); document.documentElement.removeAttribute('data-theme'); document.documentElement.classList.remove('light', 'dark') })

describe('Professional workspace', () => {
  it('loads addressed issuer evidence and confirms it with authoritative reload', async () => {
    const pending = {
      evidenceLocator: 'evidence:demo:001', lifecycleStatus: 'pending-issuer-confirmation',
      deliveryState: 'queued', channelFamily: 'qualification-education', queuedAt: '2026-10-18T00:00:00.000Z',
    }
    const confirmed = {...pending, lifecycleStatus: 'confirmed', deliveryState: 'delivered'}
    const detail = {
      evidenceLocator: pending.evidenceLocator,
      confidentialClaims: {
        qualification: {classification: {
          system: 'urn:antifraud:terminology:synthetic:education-qualification',
          version: 'demo-2026-10',
          uri: 'urn:antifraud:qualification:synthetic-bachelor-001',
          code: 'synthetic-bachelor-001',
          display: 'Synthetic bachelor-level qualification',
        }},
        assertionKind: 'employer-attestation',
      },
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({items: [pending]}))
      .mockResolvedValueOnce(Response.json(detail))
      .mockResolvedValueOnce(Response.json({status: 'confirmed', transactionId: 'virtual-demo:001'}))
      .mockResolvedValueOnce(Response.json({items: [confirmed]}))
    vi.stubGlobal('fetch', fetchMock)

    render(<ProfessionalWorkspace environment={{active: 'demo', testNetworkEnabled: false, productionEnabled: false}} profile={profile} />)
    fireEvent.click(screen.getByRole('button', {name: 'Work'}))
    fireEvent.click(screen.getByRole('button', {name: 'Issuer inbox'}))

    expect(await screen.findByRole('article', {name: 'evidence:demo:001'})).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'Open evidence'}))
    expect(await screen.findByText('synthetic-bachelor-001')).toBeVisible()
    expect(screen.getByText('demo-2026-10')).toBeVisible()
    expect(screen.getByText('Employer-reviewed evidence; issuer decision pending.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'Confirm evidence'}))
    await waitFor(() => expect(screen.getByText('confirmed', {exact: true})).toBeVisible())

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/inbox', expect.objectContaining({cache: 'no-store'}))
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/inbox/evidence%3Ademo%3A001', expect.objectContaining({cache: 'no-store'}))
    const decision = fetchMock.mock.calls[2]
    expect(decision[0]).toBe('/api/inbox/decision')
    expect(JSON.parse(decision[1].body)).toEqual({
      evidenceLocator: 'evidence:demo:001', decision: 'confirmed', issuerProofReference: 'proof:issuer:evidence:demo:001',
    })
    expect(decision[1].body).not.toMatch(/organizationReference|tenantId|channel|zone|smartContract/u)
  })

  it('offers the complete neutral management surface with Trust instead of Emergency', () => {
    vi.stubGlobal('fetch', vi.fn())
    render(<ProfessionalWorkspace environment={{active: 'demo', testNetworkEnabled: false, productionEnabled: false}} profile={profile} />)
    for (const label of ['Home', 'Clients', 'Work', 'Scheduling', 'Catalog', 'Communications', 'Trust']) expect(screen.getByRole('button', {name: label})).toBeVisible()
    expect(screen.queryByRole('button', {name: /emergency/i})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'Catalog'}))
    for (const label of ['Places', 'Public Services', 'Products']) expect(screen.getByRole('button', {name: label})).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'Trust'}))
    expect(screen.getByRole('button', {name: 'Verify an employee email'})).toBeEnabled()
  })

  it('uses the Connect Health account header and exposes dark mode', () => {
    vi.stubGlobal('fetch', vi.fn())
    render(<ProfessionalWorkspace environment={{active: 'demo', testNetworkEnabled: false, productionEnabled: false}} profile={profile} />)
    fireEvent.click(screen.getByRole('button', {name: 'Account and preferences'}))
    fireEvent.click(screen.getByRole('button', {name: 'Dark'}))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(window.localStorage.getItem('antifraud-professional.theme')).toBe('dark')
  })

  it('submits an invoice from Documents and shows only an authorized receipt', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({artifactId: 'fixture-original', fileSize: 15}, {status: 201}))
    vi.stubGlobal('fetch', fetch)
    render(<ProfessionalWorkspace environment={{active: 'demo', testNetworkEnabled: false, productionEnabled: false}} profile={profile} />)
    fireEvent.click(screen.getByRole('button', {name: 'Documents'}))
    const file = new File(['%PDF-1.4'], 'synthetic.pdf', {type: 'application/pdf'})
    fireEvent.change(screen.getByLabelText('Invoice file'), {target: {files: [file]}})
    fireEvent.click(screen.getByRole('button', {name: 'Add invoice'}))
    expect(await screen.findByText('Original saved. File integrity verified.')).toBeVisible()
    expect(fetch).toHaveBeenCalledWith('/api/documents/intake', {
      method: 'POST', headers: {'content-type': 'application/pdf'}, body: file,
    })
    fetch.mockResolvedValueOnce(Response.json({entries: [{artifactId: 'fixture-original', mediaType: 'application/pdf', origin: 'uploaded'}]}))
    fireEvent.click(screen.getByRole('button', {name: 'View saved invoices'}))
    expect(await screen.findByRole('link', {name: 'Download PDF invoice'})).toHaveAttribute(
      'href', '/api/documents/intake?artifactId=fixture-original',
    )
  })

  it('shows session provider choices and submits only an opaque linked invoice reference', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({
      providers: [{reference: 'connection:billing', label: 'Billing portal'}],
    })).mockResolvedValueOnce(Response.json({entry: {artifactId: 'linked-original'}}, {status: 201}))
    vi.stubGlobal('fetch', fetch)
    render(<ProfessionalWorkspace environment={{active: 'demo', testNetworkEnabled: false, productionEnabled: false}} profile={profile} />)
    fireEvent.click(screen.getByRole('button', {name: 'Documents'}))
    fireEvent.click(screen.getByRole('button', {name: 'Link a provider invoice'}))
    const choices = await screen.findByLabelText('Provider connection')
    fireEvent.change(choices, {target: {value: 'connection:billing'}})
    fireEvent.change(screen.getByLabelText('Provider invoice reference'), {target: {value: 'invoice:014'}})
    fireEvent.click(screen.getByRole('button', {name: 'Save linked invoice'}))
    expect(await screen.findByText('Provider invoice saved.')).toBeVisible()
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({providerReference: 'connection:billing', documentReference: 'invoice:014'})
  })

  it('shares one saved invoice and withdraws the same indexed disclosure', async () => {
    const artifactId = 'invoice-original'
    const disclosure = {id: 'grant-1', artifactId, expiresAt: 1800000000000, recipientLabel: 'Accounting firm'}
    let granted = false
    const fetch = vi.fn(async (url: string, options?: RequestInit) => {
      if (url.endsWith('?accountants=1')) return Response.json({recipients: [{reference: 'connection:firm', label: 'Accounting firm'}]})
      if (url.endsWith('?shareFor=' + artifactId)) return Response.json({entries: granted ? [disclosure] : []})
      if (options?.method === 'POST') {
        const command = JSON.parse(String(options.body))
        if (command.action === 'share') {
          expect(command).toEqual({action: 'share', artifactId, recipientReference: 'connection:firm', durationHours: 24})
          granted = true
          return Response.json({disclosure}, {status: 201})
        }
        expect(command).toEqual({action: 'revoke', artifactId, disclosureId: disclosure.id})
        granted = false
        return new Response(null, {status: 204})
      }
      return Response.json({entries: [{artifactId, origin: 'uploaded', mediaType: 'application/pdf'}]})
    })
    vi.stubGlobal('fetch', fetch)
    render(<ProfessionalWorkspace environment={{active: 'demo', testNetworkEnabled: false, productionEnabled: false}} profile={profile} />)
    fireEvent.click(screen.getByRole('button', {name: 'Documents'}))
    fireEvent.click(screen.getByRole('button', {name: 'View saved invoices'}))
    fireEvent.click(await screen.findByRole('button', {name: 'Manage access'}))
    expect(await screen.findByLabelText('Accounting connection')).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: 'Share invoice'}))
    expect(await screen.findByText('Invoice shared.')).toBeVisible()
    fireEvent.click(await screen.findByRole('button', {name: 'Withdraw access'}))
    expect(await screen.findByText('Access withdrawn.')).toBeVisible()
  })

  it('shows an issuer proof only from the scoped Gateway check', async () => {
    const artifactId = 'invoice-original'
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({entries: [{artifactId, origin: 'uploaded', mediaType: 'application/pdf'}]}))
      .mockResolvedValueOnce(Response.json({status: 'verified', artifactId, issuerReference: 'org:synthetic-supplier',
        invoiceReference: 'inv:014', manifestVersion: 'selected-version', checkoutReceiptAvailable: true, verifiedOriginals: 4, fulfillmentOriginals: 2, offlineExportAvailable: true})))
    render(<ProfessionalWorkspace environment={{active: 'demo', testNetworkEnabled: false, productionEnabled: false}} profile={profile} />)
    fireEvent.click(screen.getByRole('button', {name: 'Documents'}))
    fireEvent.click(screen.getByRole('button', {name: 'View saved invoices'}))
    fireEvent.click(await screen.findByRole('button', {name: 'Check issuer proof'}))
    expect(await screen.findByText('Issuer signature verified.')).toBeVisible()
    expect(screen.getByText('org:synthetic-supplier')).toBeVisible()
    expect(screen.getByText('2 fulfillment originals')).toBeVisible()
    expect(screen.getByRole('link', {name: 'Download payment receipt'})).toHaveAttribute('href',
      '/api/documents/intake?checkoutReceiptFor=' + artifactId + '&version=selected-version')
    expect(screen.getByRole('link', {name: 'Download offline package'})).toHaveAttribute('href', '/api/documents/intake?offlineFor=' + artifactId)
    expect(screen.queryByText('Delivery accepted')).not.toBeInTheDocument()
  })
  it('reviews an exact agreement and requests a wallet approval only after confirmation', async () => {
    const manifestVersion = 'zKYrhPPujAvZQUuttP6nRTMWZEfcWhgPSbZ1cw5K9t1SyDskzcM4B5qB9t1SyDskzcM4B'
    const reviewBinding = 'b'.repeat(64)
    const endpoint = '/api/documents/agreements'
    const send = vi.fn()
      .mockResolvedValueOnce(Response.json({manifestVersion, documentContentId: manifestVersion,
        signing: 'ordered', walletAvailable: true, reviewBinding}))
      .mockResolvedValueOnce(Response.json({manifestVersion, status: 'complete', signedCount: 2, requiredCount: 2}))
    vi.stubGlobal('fetch', send)
    render(<ProfessionalWorkspace environment={{active: "demo", testNetworkEnabled: false, productionEnabled: false}} profile={profile}/>)
    fireEvent.click(screen.getByRole('button', {name: 'Documents'}))
    fireEvent.change(screen.getByRole('textbox', {name: 'Agreement version'}), {target: {value: manifestVersion}})
    fireEvent.click(screen.getByRole('button', {name: 'Review agreement'}))
    expect(await screen.findByRole('link', {name: 'Download exact original'})).toHaveAttribute('href',
      endpoint + '?version=' + manifestVersion + '&original=1')
    expect(screen.getByRole('button', {name: 'Approve with wallet'})).toBeDisabled()
    expect(send).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('checkbox', {name: 'I reviewed this version and approve signing it.'}))
    fireEvent.click(screen.getByRole('button', {name: 'Approve with wallet'}))
    expect(await screen.findByText('Agreement fully signed.')).toBeVisible()
    expect(send).toHaveBeenLastCalledWith(endpoint, expect.objectContaining({
      method: 'POST', body: JSON.stringify({manifestVersion, reviewBinding}),
    }))
  })

  it('selects only the requested education credential before downloading the booklet', async () => {
    const endpoint = '/api/documents/education-booklets'
    const first = 'synthetic-course'
    const second = 'synthetic-degree'
    const send = vi.fn()
      .mockResolvedValueOnce(Response.json({entries: [
        {credentialVersion: first, qualificationReference: 'qualification:course', type: 'training', label: 'Animal care training'},
        {credentialVersion: second, qualificationReference: 'qualification:degree', type: 'degree', label: 'Farm operations certificate'},
      ]}))
      .mockResolvedValueOnce(new Response(null, {status: 403}))
      .mockResolvedValueOnce(new Response(null, {status: 403}))
      .mockResolvedValueOnce(new Response(null, {status: 403}))
    vi.stubGlobal('fetch', send)
    render(<ProfessionalWorkspace environment={{active: "demo", testNetworkEnabled: false, productionEnabled: false}} profile={profile}/>)
    fireEvent.click(screen.getByRole('button', {name: 'Documents'}))
    fireEvent.click(screen.getByRole('button', {name: 'Find my credentials'}))
    const download = screen.getByRole('button', {name: 'Download selected credentials'})
    const course = await screen.findByRole('checkbox', {name: 'Animal care training'})
    expect(download).toBeDisabled()
    fireEvent.click(course)
    expect(screen.getByRole('checkbox', {name: 'Farm operations certificate'})).not.toBeChecked()
    fireEvent.click(download)
    expect(await screen.findByText('The selected credentials could not be downloaded.')).toBeVisible()
    expect(send).toHaveBeenLastCalledWith(endpoint, expect.objectContaining({
      method: 'POST', body: JSON.stringify({credentialVersions: [first]}),
    }))
    for (const [paperLabel, query] of [['A4', '?format=proof-annex'], ['US Letter', '?format=proof-annex&paper=letter']]) {
      fireEvent.click(screen.getByRole('button', {name: 'Download printable signature annex (' + paperLabel + ' PDF)'}))
      expect(await screen.findByText('The printable annex could not be downloaded.')).toBeVisible()
      expect(send).toHaveBeenLastCalledWith(endpoint + query, expect.objectContaining({
        method: 'POST', body: JSON.stringify({credentialVersions: [first]}),
      }))
    }
  })

})
