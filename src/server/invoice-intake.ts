import {AntifraudGatewayClient, invoiceArtifactReference as artifactReference, readInvoiceIndexEntry as indexEntry, readProofDownloadQuery, uploadInvoiceOriginal, serveRegisteredIndexedInvoiceLink, serveRegisteredIndexedInvoiceRead, serveRegisteredInvoiceGrant, type RegisteredInvoiceCommunication} from 'antifraud-sdk-node-ts'

type DocumentConnection = Readonly<{reference: string; label: string}>
type SettlementSelection = Readonly<{invoiceReference: string; invoiceVersion: string}>
type DocumentSession = Readonly<{
  gatewayAccessToken: string
  documentProviders?: readonly DocumentConnection[]
  documentRecipients?: readonly DocumentConnection[]
  /** The deployment supplies the enrolled, protected SDK client for this session. */
  readInvoiceSettlement?: (selection: SettlementSelection) => Promise<unknown>
}>

type CheckoutSelection = Readonly<{artifactId: string; invoiceReference: string; issuerReference: string; manifestVersion: string}>
type CheckoutClient = Readonly<{
  readVerifiedIndexedInvoiceRepresentations(artifactId: string): Promise<Omit<CheckoutSelection, 'artifactId'> & {checkoutReceiptArtifactId?: string}>
  readVerifiedIndexedInvoiceCheckoutReceipt(selection: CheckoutSelection): Promise<{mediaType: string; bytes: Uint8Array}>
}>

type InvoiceIntakeConfiguration = Readonly<{
  portalOrigin: string
  gatewayEndpoint: string
  resolveSession(cookie: string): Promise<DocumentSession | undefined>
  resolveInvoiceCommunication?(cookie: string, token: string): Promise<RegisteredInvoiceCommunication | undefined>
  openCheckoutClient?: (options: ConstructorParameters<typeof AntifraudGatewayClient>[0]) => CheckoutClient | undefined
  allowLoopbackTest?: boolean
  fetch?: typeof fetch
}>

const cursorReference = /^[A-Za-z0-9_-]{1,100}$/u
const offlineMediaType = 'application/vnd.antifraud.offline-invoice+json'
const maximumOfflinePackage = 45 * 1024 * 1024
const invoiceAPI = '/v1/document-index/invoices'
const maximumCheckoutReceipt = 4096
const disclosureReference = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u
const providerReferenceShape = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/u
const media = new Map([
  ['application/pdf', {extension: 'pdf', startsWith: '%PDF-', maxBytes: 2 * 1024 * 1024}],
  ['application/xml', {extension: 'xml', startsWith: '<', maxBytes: 700 * 1024}],
])

function reply(body: object, status: number): Response {
  return Response.json(body, {status, headers: {'cache-control': 'no-store'}})
}

export function createInvoiceIntakeRoute(config: InvoiceIntakeConfiguration) {
  const origin = new URL(config.portalOrigin)
  const endpoint = new URL(config.gatewayEndpoint)
  if ([origin, endpoint].some(url => url.username || url.password || url.search || url.hash
    || (url.protocol !== 'https:' && !(config.allowLoopbackTest && url.protocol === 'http:' && url.hostname === '127.0.0.1')))
    || origin.pathname !== '/' || endpoint.pathname !== '/') throw new Error('Document intake service configuration is invalid.')

  return async function intake(request: Request): Promise<Response> {
    const reading = request.method === 'GET'
    if (reading ? request.headers.get('sec-fetch-site') !== 'same-origin' : request.headers.get('origin') !== origin.origin) {
      return reply({error: 'This request must come from the portal.'}, 403)
    }
    const cookie = request.headers.get('cookie')
    if (!cookie) return reply({error: 'Sign in to add an invoice.'}, 401)

    let session: DocumentSession
    try {
      const resolved = await config.resolveSession(cookie)
      if (!resolved?.gatewayAccessToken) return reply({error: 'Sign in to add an invoice.'}, 401)
      session = resolved
    } catch {
      return reply({error: 'The document session could not be verified.'}, 503)
    }

    const upstream = (url: string | URL | Request, init?: RequestInit) =>
      (config.fetch ?? fetch)(url, {...init, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12_000)})
    const {gatewayAccessToken: accessToken} = session
    const url = new URL(request.url)
    const resolver = config.resolveInvoiceCommunication
    const refresh = () => config.resolveSession(cookie)
    const custody = resolver ? {
      gatewayEndpoint: endpoint.origin, session, refreshSession: refresh, fetch: upstream,
      resolveInvoiceCommunication: () => resolver(cookie, accessToken), allowLoopbackTest: config.allowLoopbackTest === true,
    } : undefined
    if (reading) {
      const registered = custody && ((query: URLSearchParams) => serveRegisteredIndexedInvoiceRead(query, custody))
      if (registered && ['verifyFor', 'verifiedOriginalFor', 'checkoutReceiptFor'].some(name => url.searchParams.has(name))) {
        return registered(url.searchParams)
      }
      const readProof = (artifactId: string) => registered
        ? registered(new URLSearchParams({verifyFor: artifactId}))
        : readInvoiceProofFor(artifactId, endpoint, accessToken, upstream)

      const openCheckout = () => (config.openCheckoutClient ?? openCheckoutClient)({
        baseUrl: endpoint.origin, bearerCredential: async () => accessToken, fetch: upstream,
        allowLocalTestEndpoint: config.allowLoopbackTest,
      })
      if (url.search === '?providers=1') return reply({providers: eligibleConnections(session.documentProviders)}, 200)
      if (url.search === '?accountants=1') return reply({recipients: eligibleConnections(session.documentRecipients)}, 200)
      if (url.searchParams.has('offlineFor')) {
        return registered && url.searchParams.get('format') === 'proof-annex'
          ? registered(url.searchParams) : downloadOfflineInvoice(url, endpoint, accessToken, upstream)
      }
      if (url.searchParams.has('verifyFor')) return readInvoiceProof(url, endpoint, accessToken, upstream, openCheckout, refresh)
      if (url.searchParams.has('checkoutReceiptFor')) return downloadCheckoutReceipt(url, endpoint, accessToken, upstream, openCheckout, refresh)
      if (url.searchParams.has('settlementFor')) return readInvoiceSettlement(url, session, readProof, refresh)
      if (url.searchParams.has('shareFor')) return readInvoiceSharing(url, session, endpoint, upstream, custody)
      if (registered) return registered(url.searchParams)
      return readInvoiceIndex(url, endpoint, accessToken, upstream)
    }

    const mediaType = request.headers.get('content-type') ?? ''
    if (mediaType === 'application/json') {
      if (url.search) return reply({error: 'Invalid provider invoice reference.'}, 400)
      return submitInvoiceIntent(request, session, endpoint, upstream, custody)
    }
    const format = media.get(mediaType)
    if (!format) return reply({error: 'Choose a PDF or XML invoice.'}, 415)
    if (Number(request.headers.get('content-length')) > format.maxBytes) return reply({error: 'The invoice is too large.'}, 413)
    const bytes = await readBoundedBody(request, format.maxBytes)
    if (!bytes) return reply({error: 'The invoice is too large.'}, 413)
    if (!bytes.subarray(0, 96).toString('utf8').trimStart().startsWith(format.startsWith)) {
      return reply({error: 'Choose a PDF or XML invoice.'}, 415)
    }

    const result = await uploadInvoiceOriginal({bytes, mediaType, extension: format.extension}, {
      baseUrl: endpoint.origin, bearerCredential: async () => accessToken, fetch: upstream,
      allowLocalTestEndpoint: config.allowLoopbackTest === true,
    }, custody ? {
      resolveInvoiceCommunication: custody.resolveInvoiceCommunication,
      isCurrent: async () => (await refresh())?.gatewayAccessToken === accessToken,
    } : undefined)
    return reply(result.body, result.status)
  }
}

function eligibleConnections(choices: readonly DocumentConnection[] | undefined): readonly DocumentConnection[] {
  if (!Array.isArray(choices)) return []
  const providers = new Map<string, DocumentConnection>()
  for (const candidate of choices.slice(0, 30)) {
    if (!candidate || typeof candidate.reference !== 'string' || !providerReferenceShape.test(candidate.reference)
      || typeof candidate.label !== 'string' || !candidate.label.trim() || candidate.label.length > 100) continue
    providers.set(candidate.reference, {reference: candidate.reference, label: candidate.label})
  }
  return [...providers.values()]
}

async function submitInvoiceIntent(request: Request, session: DocumentSession, endpoint: URL, upstream: typeof fetch,
  custody?: Parameters<typeof serveRegisteredIndexedInvoiceLink>[1],
): Promise<Response> {
  const maxLinkRequestBytes = 2048
  if (Number(request.headers.get('content-length')) > maxLinkRequestBytes) return reply({error: 'Invalid provider invoice reference.'}, 400)
  const bytes = await readBoundedBody(request, maxLinkRequestBytes)
  let body: unknown
  try {
    body = bytes && JSON.parse(bytes.toString('utf8'))
  } catch {
    return reply({error: 'Invalid provider invoice reference.'}, 400)
  }
  if (body && typeof body === 'object' && !Array.isArray(body) && 'action' in body) {
    return changeInvoiceSharing(body as Record<string, unknown>, session, endpoint, upstream, custody)
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 2
    || !('providerReference' in body) || !('documentReference' in body)
    || typeof body.providerReference !== 'string' || !providerReferenceShape.test(body.providerReference)
    || typeof body.documentReference !== 'string' || !providerReferenceShape.test(body.documentReference)) {
    return reply({error: 'Invalid provider invoice reference.'}, 400)
  }
  const {providerReference, documentReference} = body
  if (!eligibleConnections(session.documentProviders).some(provider => provider.reference === providerReference)) {
    return reply({error: 'This provider connection is unavailable.'}, 403)
  }
  if (custody) return serveRegisteredIndexedInvoiceLink({providerReference, documentReference}, custody)
  try {
    const response = await upstream(new URL(invoiceAPI, endpoint), {
      method: 'POST',
      headers: {authorization: `Bearer ${session.gatewayAccessToken}`, 'content-type': 'application/json'},
      body: JSON.stringify({providerReference, documentReference}),
    })
    if (response.status !== 201) {
      await response.body?.cancel()
      const status = [400, 401, 403, 404, 409].includes(response.status) ? response.status : 502
      return reply({error: 'The provider invoice could not be saved.'}, status)
    }
    const entry = indexEntry(await response.json())
    if (entry?.origin !== 'linked') throw new Error('Invalid invoice receipt.')
    return reply({entry}, 201)
  } catch {
    return reply({error: 'The provider invoice could not be saved.'}, 502)
  }
}

function parseDisclosure(value: unknown, expected: string) {
  if (!value || typeof value !== 'object') return undefined
  const {id, artifactId, expiresAt} = value as Record<string, unknown>
  if (typeof id !== 'string' || !disclosureReference.test(id) || artifactId !== expected
    || typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt) || expiresAt <= 0) return undefined
  return {id, artifactId, expiresAt}
}

async function changeInvoiceSharing(
  body: Record<string, unknown>, session: DocumentSession, endpoint: URL, upstream: typeof fetch,
  custody?: Parameters<typeof serveRegisteredInvoiceGrant>[1],
): Promise<Response> {
  const {action, artifactId} = body
  if (typeof artifactId !== 'string' || !artifactReference.test(artifactId)) return reply({error: 'Invalid invoice sharing request.'}, 400)
  const path = `${invoiceAPI}/${artifactId}/disclosures`
  const headers = {authorization: `Bearer ${session.gatewayAccessToken}`}
  try {
    if (action === 'share') {
      const {recipientReference, durationHours} = body
      if (Object.keys(body).length !== 4 || typeof recipientReference !== 'string' || !providerReferenceShape.test(recipientReference)
        || typeof durationHours !== 'number' || ![1, 24, 168].includes(durationHours)) {
        return reply({error: 'Invalid invoice sharing request.'}, 400)
      }
      if (!eligibleConnections(session.documentRecipients).some(recipient => recipient.reference === recipientReference)) {
        return reply({error: 'This accounting connection is unavailable.'}, 403)
      }
      const expiresAt = Date.now() + durationHours * 3_600_000
      const response = custody
        ? await serveRegisteredInvoiceGrant({action, artifactId, recipientReference, expiresAt}, custody)
        : await upstream(new URL(path, endpoint), {
          method: 'POST', headers: {...headers, 'content-type': 'application/json'},
          body: JSON.stringify({recipientReference, expiresAt}),
        })
      if (response.status !== 201) return unavailableSharing(response)
      const disclosure = parseDisclosure(await response.json(), artifactId)
      if (!disclosure) throw new Error('Invalid invoice disclosure receipt.')
      return reply({disclosure}, 201)
    }
    if (action === 'revoke' && Object.keys(body).length === 3 && typeof body.disclosureId === 'string'
      && disclosureReference.test(body.disclosureId)) {
      const response = custody
        ? await serveRegisteredInvoiceGrant({action, artifactId, disclosureId: body.disclosureId}, custody)
        : await upstream(new URL(path + '/' + body.disclosureId, endpoint), {method: 'DELETE', headers})
      if (response.status !== 204) return unavailableSharing(response)
      return new Response(null, {status: 204, headers: {'cache-control': 'no-store'}})
    }
    return reply({error: 'Invalid invoice sharing request.'}, 400)
  } catch {
    return reply({error: 'The Gateway did not confirm invoice sharing.'}, 502)
  }
}

async function readInvoiceSharing(
  url: URL, session: DocumentSession, endpoint: URL, upstream: typeof fetch,
  custody?: Parameters<typeof serveRegisteredInvoiceGrant>[1],
): Promise<Response> {
  const artifactId = url.searchParams.get('shareFor')
  const cursor = url.searchParams.get('cursor')
  if (!artifactId || !artifactReference.test(artifactId)
    || [...url.searchParams.keys()].some(key => key !== 'shareFor' && key !== 'cursor')
    || url.searchParams.getAll('shareFor').length !== 1 || url.searchParams.getAll('cursor').length > 1
    || (cursor !== null && !cursorReference.test(cursor))) return reply({error: 'Invalid invoice sharing request.'}, 400)
  const target = new URL(`${invoiceAPI}/${artifactId}/disclosures`, endpoint)
  if (cursor) target.searchParams.set('cursor', cursor)
  try {
    const response = custody
      ? await serveRegisteredInvoiceGrant({action: 'list', artifactId, ...(cursor ? {cursor} : {})}, custody)
      : await upstream(target, {headers: {authorization: `Bearer ${session.gatewayAccessToken}`}})
    if (response.status !== 200) return unavailableSharing(response)
    const body = await response.json() as {entries?: unknown[]; nextCursor?: unknown}
    if (!Array.isArray(body?.entries) || body.entries.length > 25) throw new Error('Invalid invoice sharing list.')
    const labels = new Map(eligibleConnections(session.documentRecipients).map(recipient => [recipient.reference, recipient.label]))
    const entries = body.entries.map(value => {
      const entry = parseDisclosure(value, artifactId)
      if (!entry) throw new Error('Invalid invoice disclosure entry.')
      const candidate = value as {recipientReference?: string}
      return {...entry, recipientLabel: labels.get(candidate.recipientReference ?? '') ?? 'Accounting connection'}
    })
    const nextCursor = typeof body.nextCursor === 'string' && cursorReference.test(body.nextCursor) ? body.nextCursor : undefined
    return reply({entries, ...(nextCursor ? {nextCursor} : {})}, 200)
  } catch {
    return reply({error: 'The Gateway did not confirm invoice sharing.'}, 502)
  }
}

async function unavailableSharing(response: Response): Promise<Response> {
  await response.body?.cancel().catch(() => undefined)
  const status = [400, 401, 403, 404, 409].includes(response.status) ? response.status : 502
  return reply({error: 'Invoice sharing is unavailable.'}, status)
}

function openCheckoutClient(options: ConstructorParameters<typeof AntifraudGatewayClient>[0]): CheckoutClient | undefined {
  const client = new AntifraudGatewayClient(options) as AntifraudGatewayClient & Partial<CheckoutClient>
  if (typeof client.readVerifiedIndexedInvoiceRepresentations !== 'function'
    || typeof client.readVerifiedIndexedInvoiceCheckoutReceipt !== 'function') return undefined
  return {
    readVerifiedIndexedInvoiceRepresentations: client.readVerifiedIndexedInvoiceRepresentations.bind(client),
    readVerifiedIndexedInvoiceCheckoutReceipt: client.readVerifiedIndexedInvoiceCheckoutReceipt.bind(client),
  }
}

async function readInvoiceProof(
  url: URL, endpoint: URL, token: string, upstream: typeof fetch, openCheckout: () => CheckoutClient | undefined,
  refresh: () => Promise<DocumentSession | undefined>,
): Promise<Response> {
  const artifactId = url.searchParams.get('verifyFor')
  if (!artifactId || !artifactReference.test(artifactId) || url.searchParams.size !== 1) {
    return reply({error: 'Invalid invoice proof request.'}, 400)
  }
  const response = await readInvoiceProofFor(artifactId, endpoint, token, upstream)
  const client = openCheckout()
  if (!response.ok || !client) return response
  const proof = await response.json()
  if (proof.status !== 'verified') return reply(proof, 200)
  const selected = await client.readVerifiedIndexedInvoiceRepresentations(artifactId).catch(() => undefined)
  if ((await refresh().catch(() => undefined))?.gatewayAccessToken !== token) return reply({error: 'The invoice proof is unavailable.'}, 404)
  if (!selected?.checkoutReceiptArtifactId || selected.manifestVersion !== proof.manifestVersion
    || selected.issuerReference !== proof.issuerReference || selected.invoiceReference !== proof.invoiceReference) return reply(proof, 200)
  return reply({...proof, checkoutReceiptAvailable: true}, 200)
}

async function downloadCheckoutReceipt(
  url: URL, endpoint: URL, token: string, upstream: typeof fetch, openCheckout: () => CheckoutClient | undefined,
  refresh: () => Promise<DocumentSession | undefined>,
): Promise<Response> {
  const artifactId = url.searchParams.get('checkoutReceiptFor')
  const manifestVersion = url.searchParams.get('version')
  if (url.searchParams.size !== 2 || !artifactId || !artifactReference.test(artifactId)
    || !manifestVersion || !artifactReference.test(manifestVersion)) {
    return reply({error: 'Invalid checkout receipt request.'}, 400)
  }
  const unavailable = () => reply({error: 'The payment receipt is unavailable.'}, 404)
  try {
    const client = openCheckout()
    if (!client) return unavailable()
    const response = await readInvoiceProofFor(artifactId, endpoint, token, upstream)
    if (!response.ok) return unavailable()
    const proof = await response.json()
    if (proof.status !== 'verified' || proof.manifestVersion !== manifestVersion) return unavailable()
    const receipt = await client.readVerifiedIndexedInvoiceCheckoutReceipt({
      artifactId, manifestVersion, issuerReference: proof.issuerReference, invoiceReference: proof.invoiceReference,
    })
    const {bytes} = receipt
    if (receipt.mediaType !== 'application/json' || !(bytes instanceof Uint8Array) || !bytes.length
      || bytes.length > maximumCheckoutReceipt || (await refresh())?.gatewayAccessToken !== token) return unavailable()
    return new Response(Uint8Array.from(bytes), {headers: {
      'cache-control': 'no-store', 'content-type': 'application/json', 'content-length': String(bytes.length),
      'content-disposition': 'attachment; filename="checkout-receipt.json"', 'x-content-type-options': 'nosniff',
    }})
  } catch {
    return unavailable()
  }
}

async function readInvoiceProofFor(artifactId: string, endpoint: URL, token: string, upstream: typeof fetch): Promise<Response> {
  try {
    const response = await upstream(new URL(`${invoiceAPI}/${artifactId}/verification`, endpoint), {
      headers: {authorization: `Bearer ${token}`},
    })
    if (!response.ok) {
      await response.body?.cancel()
      const status = [401, 403, 404].includes(response.status) ? response.status : 502
      return reply({error: 'The invoice proof is unavailable.'}, status)
    }
    const body = await response.json() as Record<string, unknown> | undefined
    if (!body || body.artifactId !== artifactId) throw new Error('Unexpected invoice proof receipt.')
    const {status, issuerReference, invoiceReference, manifestVersion, verifiedOriginals, fulfillmentOriginals, acceptedFulfillmentOriginals} = body
    if (status === 'no-proof' || status === 'unavailable' || status === 'verification-failed') return reply({status, artifactId}, 200)
    if (status !== 'verified' || typeof issuerReference !== 'string' || !issuerReference || issuerReference.length > 180
      || typeof invoiceReference !== 'string' || !invoiceReference || invoiceReference.length > 180
      || typeof manifestVersion !== 'string' || !artifactReference.test(manifestVersion)
      || typeof verifiedOriginals !== 'number' || !Number.isInteger(verifiedOriginals) || verifiedOriginals < 2 || verifiedOriginals > 64
      || typeof fulfillmentOriginals !== 'number' || !Number.isInteger(fulfillmentOriginals)
      || fulfillmentOriginals < 0 || fulfillmentOriginals > verifiedOriginals - 2
      || (acceptedFulfillmentOriginals !== undefined && (typeof acceptedFulfillmentOriginals !== 'number'
        || !Number.isInteger(acceptedFulfillmentOriginals) || acceptedFulfillmentOriginals < 0
        || acceptedFulfillmentOriginals > fulfillmentOriginals))) throw new Error('Invalid invoice proof receipt.')
    return reply({status, artifactId, issuerReference, invoiceReference, manifestVersion, verifiedOriginals, fulfillmentOriginals,
      ...(acceptedFulfillmentOriginals === undefined ? {} : {acceptedFulfillmentOriginals}),
      ...(body.offlineExportAvailable === true ? {offlineExportAvailable: true} : {})}, 200)
  } catch {
    return reply({error: 'The invoice proof is unavailable.'}, 502)
  }
}

async function readInvoiceSettlement(
  url: URL, session: DocumentSession, readProof: (artifactId: string) => Promise<Response>,
  refresh: () => Promise<DocumentSession | undefined>,
): Promise<Response> {
  const artifactId = url.searchParams.get('settlementFor')
  if (!artifactId || !artifactReference.test(artifactId) || url.searchParams.size !== 1) {
    return reply({error: 'Invalid invoice settlement request.'}, 400)
  }
  const unavailable = () => reply({error: 'Payment status is unavailable.'}, 404)
  if (!session.readInvoiceSettlement) return unavailable()
  try {
    const proof = await readProof(artifactId)
    if (!proof.ok) return unavailable()
    const {status, invoiceReference, manifestVersion} = await proof.json()
    if (status !== 'verified') return unavailable()
    const result = await session.readInvoiceSettlement({invoiceReference, invoiceVersion: manifestVersion})
    if (!result || typeof result !== 'object' || Array.isArray(result)) return unavailable()
    const settlement = result as Record<string, unknown>
    const {currency, mode, invoiceBalanceMinor, ownerReimbursementBalanceMinor} = settlement
    if (settlement.invoiceReference !== invoiceReference || settlement.invoiceVersion !== manifestVersion ||
      typeof currency !== 'string' || !/^[A-Z]{3}$/u.test(currency) ||
      (mode !== 'direct-payment' && mode !== 'owner-reimbursement') ||
      !isBalance(invoiceBalanceMinor) || !isBalance(ownerReimbursementBalanceMinor) ||
      (mode === 'direct-payment' && ownerReimbursementBalanceMinor !== 0)) return unavailable()
    const current = await refresh()
    if (!current?.readInvoiceSettlement || current.gatewayAccessToken !== session.gatewayAccessToken) return unavailable()
    return reply({invoiceReference, currency, mode, invoiceBalanceMinor, ownerReimbursementBalanceMinor}, 200)
  } catch {
    return unavailable()
  }
}

function isBalance(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

async function downloadOfflineInvoice(url: URL, endpoint: URL, token: string, upstream: typeof fetch): Promise<Response> {
  const artifactId = url.searchParams.get('offlineFor')
  const options = readProofDownloadQuery(url.searchParams, ['offlineFor'])
  if (!artifactId || !artifactReference.test(artifactId) || !options) {
    return reply({error: 'Invalid offline invoice request.'}, 400)
  }
  try {
    const target = new URL(`${invoiceAPI}/${artifactId}/offline-package`, endpoint)
    const {format: printable, paper} = options
    if (printable) target.searchParams.set('format', printable)
    if (paper) target.searchParams.set('paper', paper)
    const response = await upstream(target, {
      headers: {authorization: `Bearer ${token}`},
    })
    if (!response.ok) {
      await response.body?.cancel()
      const status = [401, 403, 404].includes(response.status) ? response.status : 502
      return reply({error: 'The offline invoice package is unavailable.'}, status)
    }
    const size = Number(response.headers.get('content-length'))
    const mediaType = printable ? 'application/pdf' : offlineMediaType
    if (response.headers.get('content-type') !== mediaType || !response.body
      || !Number.isSafeInteger(size) || size <= 0 || size > maximumOfflinePackage) {
      await response.body?.cancel()
      throw new Error('Invalid offline invoice download.')
    }
    let sent = 0
    const bounded = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        sent += chunk.byteLength
        if (sent > size) throw new Error('Invalid offline invoice download size.')
        controller.enqueue(chunk)
      },
      flush() {
        if (sent !== size) throw new Error('Invalid offline invoice download size.')
      },
    }))
    const filename = printable ? 'invoice-signature-annex.pdf' : 'invoice-offline.json'
    return new Response(bounded, {headers: {'content-type': mediaType,
      'content-disposition': 'attachment; filename="' + filename + '"', 'content-length': String(size),
      'cache-control': 'no-store', 'x-content-type-options': 'nosniff'}})
  } catch {
    return reply({error: 'The offline invoice package is unavailable.'}, 502)
  }
}

async function readInvoiceIndex(url: URL, endpoint: URL, token: string, request: typeof fetch): Promise<Response> {
  const artifactId = url.searchParams.get('artifactId')
  const cursor = url.searchParams.get('cursor')
  if ([...url.searchParams].length > 1 || [...url.searchParams.keys()].some(name => name !== 'artifactId' && name !== 'cursor')
    || (artifactId !== null && !artifactReference.test(artifactId)) || (cursor !== null && !cursorReference.test(cursor))) {
    return reply({error: 'Invalid invoice reference or page.'}, 400)
  }
  const path = artifactId ? `${invoiceAPI}/${artifactId}/file` : invoiceAPI
  const target = new URL(path, endpoint)
  if (cursor) target.searchParams.set('cursor', cursor)
  try {
    const response = await request(target, {headers: {authorization: `Bearer ${token}`}})
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      await response.body?.cancel()
      return reply({error: 'This invoice index or original is unavailable.'}, response.status)
    }
    if (!response.ok) throw new Error('Invoice index request did not complete.')
    if (artifactId) {
      const format = response.headers.get('content-type')
      if (format !== 'application/pdf' && format !== 'application/xml' && format !== 'text/xml') {
        await response.body?.cancel()
        throw new Error('Unexpected indexed invoice format.')
      }
      return new Response(response.body, {headers: {
        'content-type': format, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        'content-disposition': format === 'application/pdf' ? 'attachment; filename="invoice.pdf"' : 'attachment; filename="invoice.xml"',
      }})
    }
    const payload = await response.json() as {entries?: unknown[]; nextCursor?: unknown}
    if (!Array.isArray(payload?.entries) || payload.entries.length > 25) throw new Error('Invalid index page.')
    const entries = payload.entries.map(indexEntry)
    if (entries.some(entry => !entry)) throw new Error('Invalid index entry.')
    const nextCursor = typeof payload.nextCursor === 'string' && cursorReference.test(payload.nextCursor)
      ? payload.nextCursor : undefined
    return reply({entries, ...(nextCursor ? {nextCursor} : {})}, 200)
  } catch {
    return reply({error: 'The Gateway did not confirm the invoice index.'}, 502)
  }
}

async function readBoundedBody(request: Request, limit: number): Promise<Buffer | undefined> {
  const reader = request.body?.getReader()
  if (!reader) return Buffer.alloc(0)
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const part = await reader.read()
      if (part.done) return Buffer.concat(chunks, length)
      length += part.value.byteLength
      if (length > limit) {
        await reader.cancel()
        return undefined
      }
      chunks.push(part.value)
    }
  } catch {
    return Buffer.alloc(0)
  } finally {
    reader.releaseLock()
  }
}
