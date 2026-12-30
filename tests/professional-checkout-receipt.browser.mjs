// Flow contract:
// 1. Open the real Professional Documents workspace as the synthetic buyer and list invoices from its Gateway index.
// 2. Verify the signed PDF and XML and download their exact originals and the payment receipt. The registered profile uses version-pinned downloads for both originals.
// 3. Open a separate browser context for a foreign tenant, verify its index excludes the invoice and deny a copied download URL.
// 4. Under the registered upload profile, file the PDF and XML and download the exact indexed originals. A provider link returns only the exact previewed original.
// 5. Share the exact invoice with the enrolled ERP recipient and prove its original is denied after withdrawal.
// 6. Download exact A4 and US Letter annexes selected from the verified version. Deny a substituted version and foreign holder. Recover the exact saved proof and originals in the matching companion package.
// 7. Withdraw the buyer's portal session and deny the index and existing download URL without changing the persisted receipt.
// Authorization: the browser never receives a Gateway token or checkout receipt hash. The BFF resolves the request's current session.
// Persistence: signed invoice proof and receipt data come from the configured Gateway and its protected store.
import assert from 'node:assert/strict'
import {execFileSync, spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {createServer as createHttpsServer} from 'node:https'
import {createServer, request} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'

const input = []
for await (const chunk of process.stdin) input.push(chunk)
const {gatewayOrigin, artifactId, ublArtifactId, pdfBytes, ublBytes, expectedBytes, buyerToken, foreignToken,
  custodyOrigin, custodyKey, manualUploads = [], providerInvoice, accountingRecipient, downloadableAnnexes, downloadablePackage} = JSON.parse(Buffer.concat(input).toString())
const gateway = new URL(gatewayOrigin)
assert.equal(gateway.hostname, '127.0.0.1')
assert.equal(gateway.protocol, custodyOrigin ? 'https:' : 'http:')
const {chromium} = await import(pathToFileURL(process.env.ANTIFRAUD_TEST_PLAYWRIGHT_MODULE).href)
const directory = await mkdtemp(join(tmpdir(), 'professional-checkout-browser-'))
const authority = join(directory, 'session.cjs')
const revocation = join(directory, 'withdrawn')
const certificate = join(directory, 'cert.pem')
const privateKey = join(directory, 'key.pem')
let server, next, browser
try {
  let gatewayEndpoint = gateway.origin
  if (!custodyOrigin) {
    execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
    '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1',
    '-keyout', privateKey, '-out', certificate], {stdio: 'ignore'})
    server = createHttpsServer({cert: await readFile(certificate), key: await readFile(privateKey)}, (incoming, outgoing) => {
      const target = gateway.origin + incoming.url
      const forwarded = request(target, {method: incoming.method, headers: {authorization: incoming.headers.authorization ?? ''}}, result => {
        outgoing.writeHead(result.statusCode, result.headers)
        result.pipe(outgoing)
      })
      forwarded.on('error', () => outgoing.destroy())
      incoming.pipe(forwarded)
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    gatewayEndpoint = 'https://127.0.0.1:' + server.address().port
  }
  const freePort = createServer()
  freePort.listen(0, '127.0.0.1')
  await once(freePort, 'listening')
  const port = freePort.address().port
  await new Promise((resolve, reject) => freePort.close(error => error ? reject(error) : resolve()))
  const origin = 'http://127.0.0.1:' + port
  await writeFile(authority, `
    const { existsSync } = require('node:fs')
    exports.resolveDocumentSession = async cookie => {
      if (cookie === 'checkout=buyer' && !existsSync(process.env.TEST_CHECKOUT_WITHDRAWAL)) {
        return {gatewayAccessToken: process.env.TEST_CHECKOUT_BUYER,
          ...(process.env.TEST_CHECKOUT_ACCOUNTANT ? {documentRecipients: [
            {reference: process.env.TEST_CHECKOUT_ACCOUNTANT, label: 'Sandbox accountant'}]} : {}),
          ...(process.env.TEST_CHECKOUT_PROVIDER ? {documentProviders: [{reference: process.env.TEST_CHECKOUT_PROVIDER, label:'Sandbox provider'}]} : {})}
      }
      if (cookie === 'checkout=foreign') return {gatewayAccessToken: process.env.TEST_CHECKOUT_FOREIGN}
    }
    if (process.env.TEST_CHECKOUT_CUSTODY_ORIGIN) {
      const custody = async (action, value) => {
        const reply = await fetch(process.env.TEST_CHECKOUT_CUSTODY_ORIGIN + '/' + action, {
          method: 'POST', headers: {authorization: 'Bearer ' + process.env.TEST_CHECKOUT_CUSTODY_KEY}, body: JSON.stringify(value),
        })
        if (!reply.ok) throw new Error('The test custody authority rejected this request.')
        return reply.json()
      }
      exports.resolveInvoiceCommunication = async () => ({
        seal: message => custody('seal', message), openVerifiedReply: ciphertext => custody('open', ciphertext),
      })
    }
  `, {mode: 0o600})
  next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', String(port)], {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {...process.env, NODE_ENV: 'development', NEXT_TELEMETRY_DISABLED: '1', NODE_EXTRA_CA_CERTS: custodyOrigin ? process.env.NODE_EXTRA_CA_CERTS : certificate,
      ANTIFRAUD_DOCUMENT_PORTAL_ORIGIN: origin, ANTIFRAUD_DOCUMENT_GATEWAY_ORIGIN: gatewayEndpoint,
      ANTIFRAUD_DOCUMENT_SESSION_MODULE: authority, ANTIFRAUD_DOCUMENT_LOOPBACK_TEST: 'true',
      ...(custodyOrigin ? {TEST_CHECKOUT_CUSTODY_ORIGIN: custodyOrigin, TEST_CHECKOUT_CUSTODY_KEY: custodyKey} : {}),
      ...(providerInvoice ? {TEST_CHECKOUT_PROVIDER: providerInvoice.providerReference} : {}),
      ...(accountingRecipient ? {TEST_CHECKOUT_ACCOUNTANT: accountingRecipient} : {}),
      TEST_CHECKOUT_BUYER: buyerToken, TEST_CHECKOUT_FOREIGN: foreignToken, TEST_CHECKOUT_WITHDRAWAL: revocation},
  })
  const initial = await waitForPortal(origin)
  assert.equal(initial.status, 200)
  await initial.body?.cancel()
  browser = await chromium.launch({headless: true})
  async function open(subject) {
    const context = await browser.newContext({acceptDownloads: true})
    await context.addCookies([{url: origin, name: 'checkout', value: subject, httpOnly: true}])
    const page = await context.newPage()
    await page.goto(origin)
    await page.getByRole('button', {name: 'Documents', exact: true}).click()
    const loaded = page.waitForResponse(response => new URL(response.url()).pathname === '/api/documents/intake' &&
      !new URL(response.url()).search && response.request().method() === 'GET')
    await page.getByRole('button', {name: 'View saved invoices'}).click()
    const response = await loaded
    assert.equal(response.status(), 200)
    const {entries} = await response.json()
    assert.ok(Array.isArray(entries))
    return {page, entries}
  }
  const {page: buyer, entries: buyerEntries} = await open('buyer')
  assert.ok(buyerEntries.some(entry => entry.artifactId === artifactId))
  assert.ok(buyerEntries.some(entry => entry.artifactId === ublArtifactId))
  const row = buyer.getByRole('listitem').filter({hasText: artifactId})
  async function downloadOriginal(link, original) {
    const [download] = await Promise.all([buyer.waitForEvent('download'), link.click()])
    assert.deepEqual(await readFile(await download.path()), Buffer.from(original, 'base64'))
    return download.suggestedFilename()
  }
  const ublRow = buyer.getByRole('listitem').filter({hasText: ublArtifactId})
  if (custodyOrigin) {
    await row.getByRole('button', {name: 'Check issuer proof'}).click()
    await downloadOriginal(row.getByRole('link', {name: 'Download verified original'}), pdfBytes)
    await ublRow.getByRole('button', {name: 'Check issuer proof'}).click()
    await downloadOriginal(ublRow.getByRole('link', {name: 'Download verified original'}), ublBytes)
  } else {
    await downloadOriginal(row.getByRole('link', {name: 'Download PDF invoice'}), pdfBytes)
    await downloadOriginal(ublRow.getByRole('link', {name: 'Download XML invoice'}), ublBytes)
    await row.getByRole('button', {name: 'Check issuer proof'}).click()
  }
  const link = row.getByRole('link', {name: 'Download payment receipt'})
  await link.waitFor()
  const href = await link.getAttribute('href')
  assert.ok(href)
  assert.equal(await downloadOriginal(link, expectedBytes), 'checkout-receipt.json')
  for (const {name, mediaType, original, artifactId: expectedId} of manualUploads) {
    const file = Buffer.from(original, 'base64')
    await buyer.getByLabel('Invoice file', {exact: true}).setInputFiles({name, mimeType: mediaType, buffer: file})
    const uploaded = buyer.waitForResponse(response => new URL(response.url()).pathname === '/api/documents/intake'
      && response.request().method() === 'POST')
    await buyer.getByRole('button', {name: 'Add invoice', exact: true}).click()
    const response = await uploaded
    assert.equal(response.status(), 201)
    assert.deepEqual(await response.json(), {artifactId: expectedId, fileSize: file.byteLength})
    const row = buyer.getByRole('listitem').filter({hasText: expectedId})
    const link = row.getByRole('link', {name: mediaType === 'application/pdf' ? 'Download PDF invoice' : 'Download XML invoice'})
    assert.equal(await downloadOriginal(link, original), mediaType === 'application/pdf' ? 'invoice.pdf' : 'invoice.xml')
  }
  if (providerInvoice) {
    await buyer.getByRole('button', {name: 'Link a provider invoice', exact: true}).click()
    await buyer.getByLabel('Provider connection', {exact: true}).selectOption(providerInvoice.providerReference)
    await buyer.getByLabel('Provider invoice reference', {exact: true}).fill(providerInvoice.documentReference)
    const filed = buyer.waitForResponse(response => new URL(response.url()).pathname === '/api/documents/intake'
      && response.request().method() === 'POST')
    await buyer.getByRole('button', {name: 'Save linked invoice', exact: true}).click()
    const response = await filed
    assert.equal(response.status(), 201)
    const {entry} = await response.json()
    assert.equal(entry.artifactId, providerInvoice.artifactId)
    assert.equal(entry.origin, 'linked')
    const row = buyer.getByRole('listitem').filter({hasText: providerInvoice.artifactId})
    await downloadOriginal(row.getByRole('link', {name: 'Download PDF invoice'}), providerInvoice.original)
  }
  if (accountingRecipient) {
    await row.getByRole('button', {name: 'Manage access', exact: true}).click()
    const access = buyer.getByRole('region', {name: 'Accounting access'})
    await access.getByLabel('Accounting connection', {exact: true}).selectOption(accountingRecipient)
    const respondTo = action => buyer.waitForResponse(response => new URL(response.url()).pathname === '/api/documents/intake'
      && response.request().method() === 'POST' && response.request().postDataJSON()?.action === action)
    const shared = respondTo('share')
    await access.getByRole('button', {name: 'Share invoice', exact: true}).click()
    assert.equal((await shared).status(), 201)
    await access.getByRole('status').getByText('Invoice shared.', {exact: true}).waitFor()
    const listing = await buyer.evaluate(async id => {
      const response = await fetch('/api/documents/intake?shareFor=' + encodeURIComponent(id), {cache: 'no-store'})
      return {status: response.status, ...await response.json()}
    }, artifactId)
    assert.equal(listing.status, 200)
    assert.equal(listing.entries.length, 1)
    const [disclosure] = listing.entries
    assert.equal(disclosure.artifactId, artifactId)
    assert.equal(disclosure.recipientLabel, 'Sandbox accountant')
    const checkRecipient = async withdrawn => {
      const proof = await fetch(custodyOrigin + '/check-grant', {method: 'POST',
        headers: {authorization: 'Bearer ' + custodyKey}, body: JSON.stringify({id: disclosure.id, withdrawn})})
      assert.equal(proof.status, 204)
    }
    await checkRecipient(false)
    const revoked = respondTo('revoke')
    await access.getByRole('button', {name: 'Withdraw access', exact: true}).click()
    assert.equal((await revoked).status(), 204)
    await access.getByText('No active access grants.', {exact: true}).waitFor()
    await checkRecipient(true)
  }
  const fetchReceipt = (page, target) => page.evaluate(async path => {
    const response = await fetch(path, {cache: 'no-store'})
    return {status: response.status, disposition: response.headers.get('content-disposition')}
  }, target)
  const offlineTargets = []
  if (downloadableAnnexes) {
    for (const [paper, label] of [['a4', 'A4'], ['letter', 'US Letter']]) {
      const link = row.getByRole('link', {name: 'Download printable signature annex (' + label + ' PDF)', exact: true})
      const target = await link.getAttribute('href')
      const query = new URL(target, origin).searchParams
      assert.equal(query.get('version'), downloadableAnnexes.version)
      assert.equal(query.get('paper') ?? 'a4', paper)
      assert.equal(await downloadOriginal(link, downloadableAnnexes[paper]), 'invoice-signature-annex.pdf')
      offlineTargets.push(target)
    }
    const altered = new URL(offlineTargets[0], origin)
    altered.searchParams.set('version', downloadableAnnexes.wrongVersion)
    assert.deepEqual(await fetchReceipt(buyer, altered.pathname + altered.search), {status: 404, disposition: null})
  }
  if (downloadablePackage) {
    const link = row.getByRole('link', {name: 'Download offline package', exact: true})
    const target = await link.getAttribute('href')
    assert.equal(new URL(target, origin).searchParams.get('version'), downloadablePackage.version)
    const [download] = await Promise.all([buyer.waitForEvent('download'), link.click()])
    assert.equal(download.suggestedFilename(), 'invoice-offline.json')
    const bundle = JSON.parse(await readFile(await download.path(), 'utf8'))
    assert.equal(bundle.manifest, downloadablePackage.manifest)
    assert.equal(bundle.proof, downloadablePackage.proof)
    assert.deepEqual(bundle.originals, downloadablePackage.originals)
    offlineTargets.push(target)
  }
  const {page: foreign, entries: foreignEntries} = await open('foreign')
  for (const target of offlineTargets) {
    assert.deepEqual(await fetchReceipt(foreign, target), {status: 404, disposition: null})
  }
  const buyerOriginals = [artifactId, ublArtifactId, ...manualUploads.map(upload => upload.artifactId), providerInvoice?.artifactId]
  assert.ok(foreignEntries.every(entry => !buyerOriginals.includes(entry.artifactId)))
  assert.deepEqual(await fetchReceipt(foreign, href), {status: 404, disposition: null})
  for (const upload of manualUploads) {
    assert.deepEqual(await fetchReceipt(foreign, '/api/documents/intake?artifactId=' + upload.artifactId),
      {status: 404, disposition: null})
  }
  await writeFile(revocation, '', {mode: 0o600})
  for (const target of offlineTargets) {
    assert.deepEqual(await fetchReceipt(buyer, target), {status: 401, disposition: null})
  }
  assert.deepEqual(await fetchReceipt(buyer, href), {status: 401, disposition: null})
  assert.deepEqual(await fetchReceipt(buyer, '/api/documents/intake'), {status: 401, disposition: null})
  for (const upload of manualUploads) {
    assert.deepEqual(await fetchReceipt(buyer, '/api/documents/intake?artifactId=' + upload.artifactId),
      {status: 401, disposition: null})
  }
  console.log('PROFESSIONAL_CHECKOUT_RECEIPT_BROWSER_OK')
} finally {
  if (browser) await browser.close()
  if (next && next.exitCode === null) {
    next.kill('SIGTERM')
    await once(next, 'exit')
  }
  if (server) {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
  await rm(directory, {recursive: true, force: true})
}

async function waitForPortal(origin) {
  const deadline = Date.now() + 65_000
  while (Date.now() < deadline && next?.exitCode === null) {
    try {
      return await fetch(origin, {signal: AbortSignal.timeout(Math.max(1, deadline - Date.now()))})
    } catch {
      await wait(200)
    }
  }
  throw new Error('The Professional portal did not become ready.')
}
