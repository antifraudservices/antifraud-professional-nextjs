// Flow contract: An offline download streams only the exact package authorized by the Gateway. The same-origin browser submits only PDF or XML bytes. The server resolves the current session, invokes the released SDK with its scoped credential, and confirms exact authorized readback before reporting success. Printable annex downloads preserve the supported paper choice and reject invalid combinations. Checkout receipts bind the selected signed invoice version and must survive a portal session recheck.
// Registered proof reads, index reads, printable annex downloads, manual uploads and invoice sharing fail closed when session custody is unavailable. The hosted browser route only accepts an authority that supports registered encrypted Communications.
// @vitest-environment node
import {createHash} from 'node:crypto'
import {mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {describe, expect, it, vi} from 'vitest'
import {createInvoiceIntakeRoute} from './invoice-intake'
import {GET as listInvoices, POST as addInvoice} from '../app/api/documents/intake/route'

const bytes = Buffer.from('%PDF-1.4\n%%EOF\n')
const portal = 'https://portal.example.invalid'
const gateway = 'https://document-gateway.example.invalid'
const session = 'signed-opaque-test-session'
const responseStatus = () => ({id: 'session:test', gatewayAccessToken: session})
const upload = (headers = {}, body: BodyInit = new Uint8Array(bytes)) => new Request(portal + '/api/documents/intake', {
  method: 'POST', headers: {origin: portal, 'content-type': 'application/pdf', cookie: 'session=opaque', ...headers}, body,
})

describe('hosted invoice intake transport', () => {
  it('requires a registered encrypted authority for both browser operations', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'invoice-session-contract-'))
    const withoutTransport = join(directory, 'session.cjs')
    const enrolled = join(directory, 'registered.cjs')
    try {
      const resolveSession = 'exports.resolveDocumentSession = async () => undefined;'
      await writeFile(withoutTransport, resolveSession)
      await writeFile(enrolled, resolveSession + 'exports.resolveInvoiceCommunication = async () => undefined;')
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('ANTIFRAUD_DOCUMENT_PORTAL_ORIGIN', portal)
      vi.stubEnv('ANTIFRAUD_DOCUMENT_GATEWAY_ORIGIN', gateway)
      vi.stubEnv('ANTIFRAUD_DOCUMENT_LOOPBACK_TEST', 'true')
      const list = () => listInvoices(new Request(portal + '/api/documents/intake', {
        headers: {'sec-fetch-site': 'same-origin', cookie: 'session=opaque'},
      }))

      vi.stubEnv('ANTIFRAUD_DOCUMENT_SESSION_MODULE', withoutTransport)
      expect((await list()).status).toBe(503)
      expect((await addInvoice(upload())).status).toBe(503)

      vi.stubEnv('NODE_ENV', 'development')
      expect((await list()).status).toBe(503)

      vi.stubEnv('ANTIFRAUD_DOCUMENT_SESSION_MODULE', enrolled)
      expect((await list()).status).toBe(401)
      expect((await addInvoice(upload())).status).toBe(401)
    } finally {
      vi.unstubAllEnvs()
      await rm(directory, {recursive: true, force: true})
    }
  })
})

describe('authorized invoice intake', () => {
  it('calls the released SDK by scoped session and checks the authoritative file', async () => {
    let expectedId = ''
    const requests: string[] = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const url = String(input)
      requests.push(url)
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ' + session)
      expect(init?.redirect).toBe('error')
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        expectedId = body.document.documents[0].attachment.contentId
        expect(body.document.documents[0].attachment.digest).toBe(createHash('sha3-384').update(bytes).digest('base64'))
        expect(Buffer.from(body.attachment.data.base64, 'base64url')).toEqual(bytes)
        expect(body.tenantId).toBeUndefined()
        return Response.json({artifact: {artifactId: expectedId, objectName: 'private-object', byteCount: bytes.length},
          indexEntry: {artifactId: expectedId, classification: 'https://schema.org/Invoice', origin: 'uploaded',
            mediaType: 'application/pdf', indexedAt: '2026-12-26T18:00:00.000Z'}}, {status: 201})
      }
      expect(url).toBe(gateway + '/v1/confidential-artifacts/' + expectedId)
      return new Response(bytes)
    })
    const resolveSession = vi.fn(async cookie => cookie === 'session=opaque' ? responseStatus() : undefined)
    const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, resolveSession, fetch})
    const result = await route(upload())
    expect(result.status).toBe(201)
    expect(result.headers.get('cache-control')).toBe('no-store')
    expect(await result.json()).toEqual({artifactId: expectedId, fileSize: bytes.length})
    expect(requests).toHaveLength(2)
    expect(resolveSession).toHaveBeenCalledWith('session=opaque')
  })

  it('rejects cross-origin, anonymous, oversized and non-document input before transport', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway,
      resolveSession: async cookie => cookie === 'session=opaque' ? responseStatus() : undefined, fetch})
    for (const [request, code] of [
      [upload({origin: 'https://wrong.example.invalid'}), 403],
      [upload({cookie: '', authorization: 'Bearer browser-token'}), 401],
      [upload({'content-type': 'application/json'}, '{"organizationReference":"browser-controlled"}'), 400],
      [upload({'content-length': '2097153'}), 413],
      [upload({'content-type': 'application/pdf'}, 'plain text'), 415],
    ] as const) expect((await route(request)).status).toBe(code)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('accepts a two-MiB PDF and rejects oversized PDF streams and XML before Gateway admission', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({}, {
      status: 409, headers: {'x-antifraud-upload-reason': 'quota-limit'},
    }))
    const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway,
      resolveSession: async () => responseStatus(), fetch})
    const large = new Uint8Array(2 * 1024 * 1024)
    large.set(bytes)
    expect((await route(upload({}, large))).status).toBe(409)
    expect(fetch).toHaveBeenCalledTimes(1)
    fetch.mockClear()
    const oversized = new Uint8Array(large.length + 1)
    oversized.set(large)
    expect((await route(upload({}, oversized))).status).toBe(413)
    const xml = '<Invoice>' + ' '.repeat(700 * 1024) + '</Invoice>'
    expect((await route(upload({'content-type': 'application/xml'}, xml))).status).toBe(413)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('reports an upload limit without returning provider details or attempting a download', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({error: 'private provider message'}, {
      status: 409, headers: {'x-antifraud-upload-reason': 'quota-limit'},
    }))
    const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway,
      resolveSession: async () => responseStatus(), fetch})
    const response = await route(upload())
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({error: 'Your document storage limit has been reached.'})
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('does not report success when readback differs and never exposes upstream internals', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      if (init?.method === 'GET') return new Response(Buffer.from('%PDF-9.0\n%%EOF\n'))
      const submitted = JSON.parse(String(init?.body))
      return Response.json({artifact: {
        artifactId: submitted.document.documents[0].attachment.contentId,
        byteCount: bytes.length,
      }, indexEntry: {artifactId: submitted.document.documents[0].attachment.contentId, classification: 'https://schema.org/Invoice',
        origin: 'uploaded', mediaType: 'application/pdf', indexedAt: '2026-12-26T18:00:00.000Z'}}, {status: 201})
    })
    const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, resolveSession: async () => responseStatus(), fetch})
    const response = await route(upload())
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({error: 'The Gateway did not confirm the original.'})
    expect(fetch).toHaveBeenCalledTimes(2)

    fetch.mockClear()
    fetch.mockResolvedValue(Response.json({error: 'private detail'}, {status: 403}))
    const rejected = await route(upload())
    expect(rejected.status).toBe(502)
    expect(await rejected.json()).toEqual({error: 'The Gateway did not confirm the original.'})
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('lists and downloads indexed originals without exposing session authority', async () => {
    const reference = 'zKYrhPPujAvZQUuttP6nRTMWZEfcWhgPSbZ1cw3dWh54GtHtDMphpTG5qB9t1SyDskzcM4B'
    const entry = {artifactId: reference, classification: 'https://schema.org/Invoice',
      mediaType: 'application/pdf', origin: 'uploaded', indexedAt: '2026-12-26T18:00:00.000Z'}
    const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ' + session)
      if (String(url).endsWith('/file')) return new Response(bytes, {headers: {'content-type': 'application/pdf'}})
      return Response.json({entries: [{...entry, private: 'private'}]})
    })
    const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
      resolveSession: async value => value === 'session=opaque' ? responseStatus() : undefined})
    const get = (suffix = '', site = 'same-origin') => new Request(portal + '/api/documents/intake' + suffix,
      {headers: {'sec-fetch-site': site, cookie: 'session=opaque'}})
    const rejected = await route(get('', 'cross-site'))
    expect(rejected.status).toBe(403)
    const result = await route(get())
    expect(await result.json()).toEqual({entries: [entry]})
    const original = await route(get('?artifactId=' + reference))
    expect(original.status).toBe(200)
    expect(original.headers.get('content-disposition')).toBe('attachment; filename="invoice.pdf"')
    expect(Buffer.from(await original.arrayBuffer())).toEqual(bytes)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('links only an enrolled provider and keeps its authority out of the response', async () => {
    const provider = {reference: 'connection:billing', label: 'Billing portal', remoteAccount: 'private'}
    const entry = {
      artifactId: 'zKYrhPPujAvZQUuttP6nRTMWZEfcWhgPSbZ1cw3dWh54GtHtDMphpTG5qB9t1SyDskzcM4B',
      classification: 'https://schema.org/Invoice', origin: 'linked' as const,
      mediaType: 'application/pdf', indexedAt: '2026-12-26T18:00:00.000Z',
    }
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      expect(String(input)).toBe(gateway + '/v1/document-index/invoices')
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ' + session)
      expect(JSON.parse(String(init?.body))).toEqual({providerReference: provider.reference, documentReference: 'invoice:014'})
      return Response.json({...entry, remoteAccount: 'private'}, {status: 201})
    })
    const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
      resolveSession: async () => ({...responseStatus(), documentProviders: [provider]})})
    const providers = await route(new Request(portal + '/api/documents/intake?providers=1', {
      headers: {'sec-fetch-site': 'same-origin', cookie: 'session=opaque'},
    }))
    expect(await providers.json()).toEqual({providers: [{reference: provider.reference, label: provider.label}]})
    const post = (intent: object) => route(upload({'content-type': 'application/json'}, JSON.stringify(intent)))
    expect((await post({providerReference: 'connection:other', documentReference: 'invoice:014'})).status).toBe(403)
    expect((await post({providerReference: provider.reference, documentReference: 'https://supplier.invalid/invoice'})).status).toBe(400)
    expect((await post({providerReference: provider.reference, documentReference: 'invoice:014', tenantId: 'browser'})).status).toBe(400)
    const linked = await post({providerReference: provider.reference, documentReference: 'invoice:014'})
    expect(linked.status).toBe(201)
    expect(await linked.json()).toEqual({entry})
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('shares and revokes an indexed original for an enrolled accounting connection', async () => {
    const artifactId = 'zKYrhPPujAvZQUuttP6nRTMWZEfcWhgPSbZ1cw5K9t1SyDskzcM4B5qB9t1SyDskzcM4B'
    const connection = {reference: 'connection:accounting', label: 'Accountant', installationKey: 'private'}
    const disclosureId = '34ac0c01-c3f2-40a5-a221-c4190b581cd2'
    const path = '/v1/document-index/invoices/' + artifactId + '/disclosures'
    let expiresAt = 0
    const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
      const method = init?.method ?? 'GET'
      expect(new URL(String(url)).pathname).toBe(path + (method === 'DELETE' ? '/' + disclosureId : ''))
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ' + session)
      if (method === 'DELETE') return new Response(null, {status: 204})
      if (method === 'POST') {
        const command = JSON.parse(String(init?.body))
        expect(command.recipientReference).toBe(connection.reference)
        expect(Object.keys(command).sort()).toEqual(['expiresAt', 'recipientReference'])
        expiresAt = command.expiresAt
        expect(expiresAt).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000)
      }
      const receipt = {id: disclosureId, artifactId, expiresAt, sourceOrganizationReference: 'private-source'}
      return method === 'POST' ? Response.json(receipt, {status: 201})
        : Response.json({entries: [{...receipt, recipientReference: connection.reference}]})
    })
    const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
      resolveSession: async () => ({...responseStatus(), documentRecipients: [connection]})})
    const get = (query: string) => route(new Request(portal + '/api/documents/intake?' + query,
      {headers: {'sec-fetch-site': 'same-origin', cookie: 'session=opaque'}}))
    const post = (body: object) => route(upload({'content-type': 'application/json'}, JSON.stringify(body)))
    expect(await (await get('accountants=1')).json()).toEqual({recipients: [{reference: connection.reference, label: connection.label}]})
    const share = {action: 'share', artifactId, recipientReference: connection.reference, durationHours: 24}
    expect((await post({...share, recipientReference: 'connection:unregistered'})).status).toBe(403)
    expect((await post({...share, sourceOrganizationReference: 'another-source'})).status).toBe(400)
    const created = await post(share)
    expect(created.status).toBe(201)
    expect(await created.json()).toEqual({disclosure: {id: disclosureId, artifactId, expiresAt}})
    expect(await (await get('shareFor=' + artifactId)).json()).toEqual({
      entries: [{id: disclosureId, artifactId, expiresAt, recipientLabel: connection.label}],
    })
    expect((await post({action: 'revoke', artifactId, disclosureId})).status).toBe(204)
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('returns scoped invoice proof summaries without exposing proof or key material', async () => {
    const artifactId = 'zKYrhPPujAvZQUuttP6nRTMWZEfcWhgPSbZ1cw5K9t1SyDskzcM4B5qB9t1SyDskzcM4B'
    const receipt = {status: 'verified', artifactId, issuerReference: 'org:supplier', invoiceReference: 'invoice:014',
      manifestVersion: artifactId, verifiedOriginals: 4, fulfillmentOriginals: 2}
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      expect(String(input)).toBe(gateway + '/v1/document-index/invoices/' + artifactId + '/verification')
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ' + session)
      return Response.json({...receipt, key: 'private', proof: 'private'})
    })
    const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
      resolveSession: async () => responseStatus()})
    const get = (query: string) => route(new Request(portal + '/api/documents/intake?' + query, {
      headers: {'sec-fetch-site': 'same-origin', cookie: 'session=opaque'},
    }))
    expect((await get('verifyFor=' + artifactId + '&issuer=other')).status).toBe(400)
    expect((await get('verifyFor=arbitrary-url')).status).toBe(400)
    expect(await (await get('verifyFor=' + artifactId)).json()).toEqual(receipt)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('downloads an authorized invoice package through the same-origin portal', async () => {
    const artifactId = 'zKYrhPPujAvZQUuttP6nRTMWZEfcWhgPSbZ1cw5K9t1SyDskzcM4B5qB9t1SyDskzcM4B'
    const mediaType = 'application/vnd.antifraud.offline-invoice+json'
    let upstreamType = mediaType
    let allowed = true
    const contents = '{"profile":"offline-invoice-package-v1"}'
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      expect(String(input)).toBe(gateway + '/v1/document-index/invoices/' + artifactId + '/offline-package')
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ' + session)
      if (!allowed) return new Response(null, {status: 403})
      return new Response(contents, {headers: {'content-type': upstreamType, 'content-length': String(contents.length)}})
    })
    const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
      resolveSession: async () => responseStatus()})
    const get = (query: string, site = 'same-origin') => route(new Request(portal + '/api/documents/intake?' + query, {
      headers: {'sec-fetch-site': site, cookie: 'session=opaque'},
    }))
    expect((await get('offlineFor=' + artifactId, 'cross-site')).status).toBe(403)
    expect((await get('offlineFor=' + artifactId + '&source=other')).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
    const download = await get('offlineFor=' + artifactId)
    expect(download.status).toBe(200)
    expect(download.headers.get('content-disposition')).toBe('attachment; filename="invoice-offline.json"')
    expect(download.headers.get('cache-control')).toBe('no-store')
    expect(await download.text()).toBe(contents)
    upstreamType = 'text/html'
    expect((await get('offlineFor=' + artifactId)).status).toBe(502)
    allowed = false
    expect((await get('offlineFor=' + artifactId)).status).toBe(403)
  })

  it('streams the printable annex from the same authenticated offline export', async () => {
    const artifactId = 'zKYrhPPujAvZQUuttP6nRTMWZEfcWhgPSbZ1cw5K9t1SyDskzcM4B5qB9t1SyDskzcM4B'
    const pdf = '%PDF-annex'
    let targetQuery = '?format=proof-annex'
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      expect(String(input)).toBe(gateway + '/v1/document-index/invoices/' + artifactId + '/offline-package' + targetQuery)
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ' + session)
      return new Response(pdf, {headers: {'content-type': 'application/pdf', 'content-length': String(pdf.length)}})
    })
    const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
      resolveSession: async () => responseStatus()})
    const get = (query: string) => route(new Request(portal + '/api/documents/intake?' + query, {
      headers: {'sec-fetch-site': 'same-origin', cookie: 'session=opaque'},
    }))
    const query = 'offlineFor=' + artifactId + '&format=proof-annex'
    expect((await get(query + '&format=proof-annex')).status).toBe(400)
    expect((await get('offlineFor=' + artifactId + '&format=foreign')).status).toBe(400)
    expect((await get(query + '&paper=letter&paper=a4')).status).toBe(400)
    expect((await get(query + '&paper=a3')).status).toBe(400)
    expect((await get('offlineFor=' + artifactId + '&paper=letter')).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
    const response = await get(query)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="invoice-signature-annex.pdf"')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.text()).toBe(pdf)
    targetQuery = '?format=proof-annex&paper=letter'
    const letter = await get(query + '&paper=letter')
    expect(letter.status).toBe(200)
    expect(await letter.text()).toBe(pdf)
  })

})

it('loads only the settlement bound to the verified original and withholds results after session withdrawal', async () => {
  const artifactId = 'zKYrhPPujAvZQUuttP6nRTMWZEfcWhgPSbZ1cw5K9t1SyDskzcM4B5qB9t1SyDskzcM4B'
  const invoice = {invoiceReference: 'invoice:vet-129', invoiceVersion: artifactId}
  const fetched = vi.fn<typeof globalThis.fetch>(async input => {
    expect(String(input)).toBe(gateway + '/v1/document-index/invoices/' + artifactId + '/verification')
    return Response.json({status: 'verified', artifactId, issuerReference: 'org:clinic',
      invoiceReference: invoice.invoiceReference, manifestVersion: invoice.invoiceVersion,
      verifiedOriginals: 2, fulfillmentOriginals: 0})
  })
  const summary = {...invoice, currency: 'USD', mode: 'owner-reimbursement',
    invoiceBalanceMinor: 0, ownerReimbursementBalanceMinor: 8000}
  let active = true
  const readInvoiceSettlement = vi.fn(async (_binding: typeof invoice) => summary)
  const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch: fetched,
    resolveSession: async () => active ? {...responseStatus(), readInvoiceSettlement} : undefined})
  const get = (query: string) => route(new Request(portal + '/api/documents/intake?' + query, {
    headers: {'sec-fetch-site': 'same-origin', cookie: 'session=opaque'},
  }))
  expect((await get('settlementFor=' + artifactId + '&tenant=foreign')).status).toBe(400)
  expect(fetched).not.toHaveBeenCalled()
  const first = await get('settlementFor=' + artifactId)
  expect(first.status).toBe(200)
  expect(first.headers.get('cache-control')).toBe('no-store')
  const {invoiceVersion: _, ...visible} = summary
  expect(await first.json()).toEqual(visible)
  expect(readInvoiceSettlement).toHaveBeenCalledWith(invoice)
  readInvoiceSettlement.mockResolvedValueOnce({...summary, invoiceVersion: 'different-version'})
  expect((await get('settlementFor=' + artifactId)).status).toBe(404)
  readInvoiceSettlement.mockImplementationOnce(async () => {active = false; return summary})
  expect((await get('settlementFor=' + artifactId)).status).toBe(404)
})

it('offers and downloads the exact checkout receipt only for the selected invoice and current session', async () => {
  const artifactId = 'zKYrhPPujAvZQUuttP6nRTMWZEfcWhgPSbZ1cw5K9t1SyDskzcM4B5qB9t1SyDskzcM4B'
  const manifestVersion = artifactId.slice(0, -1) + 'C'
  const selection = {artifactId, invoiceReference: 'invoice:licence', issuerReference: 'org:licence-seller', manifestVersion}
  const original = new TextEncoder().encode('{"receipt":"exact checkout"}\n')
  let active = true
  let associated = true
  const fetch = vi.fn(async () => Response.json({status: 'verified', ...selection, verifiedOriginals: 2, fulfillmentOriginals: 0}))
  const readVerifiedIndexedInvoiceRepresentations = vi.fn(async () => ({...selection, checkoutReceiptArtifactId: associated ? artifactId : undefined}))
  const readVerifiedIndexedInvoiceCheckoutReceipt = vi.fn(async () => ({bytes: original, mediaType: 'application/json'}))
  const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
    resolveSession: async cookie => active && cookie === 'session=opaque' ? responseStatus() : undefined,
    openCheckoutClient: () => ({readVerifiedIndexedInvoiceRepresentations, readVerifiedIndexedInvoiceCheckoutReceipt}),
  })
  const get = (query: string, cookie = 'session=opaque') => route(new Request(portal + '/api/documents/intake?' + query, {
    headers: {'sec-fetch-site': 'same-origin', cookie},
  }))
  const proof = await (await get('verifyFor=' + artifactId)).json()
  expect(proof.checkoutReceiptAvailable).toBe(true)
  expect(proof.checkoutReceiptArtifactId).toBeUndefined()
  associated = false
  expect((await (await get('verifyFor=' + artifactId)).json()).checkoutReceiptAvailable).toBeUndefined()
  const path = 'checkoutReceiptFor=' + artifactId + '&version=' + manifestVersion
  expect((await get(path + '&tenant=foreign')).status).toBe(400)
  expect((await get(path, 'session=foreign')).status).toBe(401)
  expect((await get('checkoutReceiptFor=' + artifactId + '&version=' + artifactId)).status).toBe(404)
  expect(readVerifiedIndexedInvoiceCheckoutReceipt).not.toHaveBeenCalled()
  associated = true
  const result = await get(path)
  expect(result.status).toBe(200)
  expect(result.headers.get('content-disposition')).toBe('attachment; filename="checkout-receipt.json"')
  expect(result.headers.get('cache-control')).toBe('no-store')
  expect(new Uint8Array(await result.arrayBuffer())).toEqual(original)
  expect(readVerifiedIndexedInvoiceCheckoutReceipt).toHaveBeenCalledWith(selection)
  readVerifiedIndexedInvoiceCheckoutReceipt.mockImplementationOnce(async () => {
    active = false
    return {bytes: original, mediaType: 'application/json'}
  })
  expect((await get(path)).status).toBe(404)
})

it('never falls back to direct Gateway GET when the registered invoice custody is unavailable', async () => {
  const resolveInvoiceCommunication = vi.fn(async () => undefined)
  const fetch = vi.fn<typeof globalThis.fetch>()
  const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
    resolveSession: async () => responseStatus(), resolveInvoiceCommunication})
  const {buildSha3_384EvidenceContentIdFromDigest} = await import('antifraud-data-utils-ts')
  const artifactId = buildSha3_384EvidenceContentIdFromDigest(createHash('sha3-384').update(bytes).digest())
  for (const query of ['?verifyFor=' + artifactId, '?artifactId=' + artifactId, '', '?cursor=next-page']) {
    const response = await route(new Request(portal + '/api/documents/intake' + query, {
      headers: {'sec-fetch-site': 'same-origin', cookie: 'session=opaque'},
    }))
    expect(response.status).toBe(404)
  }
  expect(resolveInvoiceCommunication).toHaveBeenCalledWith('session=opaque', session)
  expect(fetch).not.toHaveBeenCalled()
})


it('withholds a registered manual upload when the current session has no custody', async () => {
  const resolveInvoiceCommunication = vi.fn(async () => undefined)
  const fetch = vi.fn<typeof globalThis.fetch>()
  const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
    resolveSession: async () => responseStatus(), resolveInvoiceCommunication})
  const result = await route(upload())
  expect(result.status).toBe(404)
  expect(resolveInvoiceCommunication).toHaveBeenCalledWith('session=opaque', session)
  expect(fetch).not.toHaveBeenCalled()
})


it('never submits a provider invoice reference without the configured registered custody', async () => {
  const provider = {reference: 'provider:authorized', label: 'Provider'}
  const resolveInvoiceCommunication = vi.fn(async () => undefined)
  const fetch = vi.fn<typeof globalThis.fetch>()
  const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
    resolveSession: async () => ({...responseStatus(), documentProviders: [provider]}), resolveInvoiceCommunication})
  const linked = await route(upload({'content-type': 'application/json'},
    JSON.stringify({providerReference: provider.reference, documentReference: 'invoice:42'})))
  expect(linked.status).toBe(404)
  expect(resolveInvoiceCommunication).toHaveBeenCalledWith('session=opaque', session)
  expect(fetch).not.toHaveBeenCalled()
})

it('keeps invoice sharing off direct Gateway routes when registered custody is unavailable', async () => {
  const artifactId = 'zKYrhPPujAvZQUuttP6nRTMWZEfcWhgPSbZ1cw5K9t1SyDskzcM4B5qB9t1SyDskzcM4B'
  const connection = {reference: 'connection:accounting', label: 'Accountant'}
  const disclosureId = '34ac0c01-c3f2-40a5-a221-c4190b581cd2'
  const resolveInvoiceCommunication = vi.fn(async () => undefined)
  const fetch = vi.fn<typeof globalThis.fetch>()
  const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
    resolveSession: async () => ({...responseStatus(), documentRecipients: [connection]}), resolveInvoiceCommunication})
  const post = (command: object) => route(upload({'content-type': 'application/json'}, JSON.stringify(command)))
  expect((await post({action: 'share', artifactId, recipientReference: connection.reference, durationHours: 1})).status).toBe(404)
  expect((await route(new Request(portal + '/api/documents/intake?shareFor=' + artifactId,
    {headers: {'sec-fetch-site': 'same-origin', cookie: 'session=opaque'}}))).status).toBe(404)
  expect((await post({action: 'revoke', artifactId, disclosureId})).status).toBe(404)
  expect(resolveInvoiceCommunication).toHaveBeenCalledTimes(3)
  expect(fetch).not.toHaveBeenCalled()
})


it('never uses a direct Gateway route for a registered printable invoice annex or companion package', async () => {
  const {buildSha3_384EvidenceContentIdFromDigest} = await import('antifraud-data-utils-ts')
  const artifactId = buildSha3_384EvidenceContentIdFromDigest(createHash('sha3-384').update(bytes).digest())
  const version = buildSha3_384EvidenceContentIdFromDigest(createHash('sha3-384').update('verified-version').digest())
  const resolveInvoiceCommunication = vi.fn(async () => undefined)
  const fetch = vi.fn<typeof globalThis.fetch>()
  const route = createInvoiceIntakeRoute({portalOrigin: portal, gatewayEndpoint: gateway, fetch,
    resolveSession: async () => responseStatus(), resolveInvoiceCommunication})
  const get = (query: string) => route(new Request(portal + '/api/documents/intake?' + query,
    {headers: {'sec-fetch-site': 'same-origin', cookie: 'session=opaque'}}))
  const query = 'offlineFor=' + artifactId + '&format=proof-annex'
  expect((await get(query + '&version=' + version + '&paper=letter')).status).toBe(404)
  expect((await get(query)).status).toBe(400)
  expect((await get(query + '&version=' + version + '&version=' + version)).status).toBe(400)
  expect((await get('offlineFor=' + artifactId + '&version=' + version)).status).toBe(404)
  expect((await get('offlineFor=' + artifactId)).status).toBe(400)
  expect(resolveInvoiceCommunication).toHaveBeenCalledTimes(2)
  expect(fetch).not.toHaveBeenCalled()
})
