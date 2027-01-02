// Flow contract: the portal accepts a same-origin POST and delegates its Firebase exchange only to the installed authority. A missing authority, a foreign origin or a runtime failure never returns a session cookie.
// Agreement operations require registered session custody. A signed-in holder without that custody cannot call the Gateway.
import {mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach, expect, test, vi} from 'vitest'
import {register} from '../instrumentation'
import {POST} from '../app/api/documents/session/route'
import {POST as end} from '../app/api/documents/session/end/route'
import {GET as agreement} from '../app/api/documents/agreements/route'

const origin = 'https://portal.example.invalid'
afterEach(() => vi.unstubAllEnvs())

test('withholds agreement access when the configured session has no registered custody', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'antifraud-agreement-session-'))
  const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, {status: 404}))
  try {
    const modulePath = join(directory, 'authority.cjs')
    await writeFile(modulePath, "exports.resolveDocumentSession = async () => ({gatewayAccessToken: 'scoped'})")
    vi.stubEnv('ANTIFRAUD_DOCUMENT_PORTAL_ORIGIN', origin)
    vi.stubEnv('ANTIFRAUD_DOCUMENT_GATEWAY_ORIGIN', 'https://gateway.example.invalid')
    vi.stubEnv('ANTIFRAUD_DOCUMENT_SESSION_MODULE', modulePath)
    const response = await agreement(new Request(origin + '/api/documents/agreements?inbox=1', {
      headers: {'sec-fetch-site': 'same-origin', cookie: 'session=holder'},
    }))
    expect(response.status).toBe(401)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(request).not.toHaveBeenCalled()
  } finally {
    request.mockRestore()
    await rm(directory, {recursive: true, force: true})
  }
})

test('uses the configured authority without enabling another origin', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'antifraud-session-route-'))
  try {
    const modulePath = join(directory, 'authority.cjs')
    await writeFile(modulePath, `exports.exchangeDocumentPortalSession = async request => {
      if (request.url === 'https://portal.example.invalid/api/documents/session' && request.headers.get('authorization') === 'Bearer approved') {
        return new Response(null, {status:204,headers:{'set-cookie':'__Host-antifraud-documents=fixture; Path=/; Secure; HttpOnly'}})
      }
      throw new Error('private authority failure')
    }`)
    const call = (requestOrigin = origin, credential = 'approved', host = 'portal.example.invalid') => POST(new Request('http://next-internal:8080/api/documents/session', {
      method: 'POST', headers: {origin:requestOrigin, host, authorization:'Bearer ' + credential},
    }))
    vi.stubEnv('ANTIFRAUD_DOCUMENT_PORTAL_ORIGIN', origin)
    vi.stubEnv('ANTIFRAUD_DOCUMENT_SESSION_MODULE', '')
    expect((await call()).status).toBe(503)
    vi.stubEnv('ANTIFRAUD_DOCUMENT_SESSION_MODULE', modulePath)
    const response = await call()
    expect(response.status).toBe(204)
    expect(response.headers.get('set-cookie')).toContain('__Host-antifraud-documents=fixture')
    expect((await call('https://foreign.example.invalid')).status).toBe(403)
    expect((await call(origin, 'approved', 'foreign.example.invalid')).status).toBe(403)
    const unavailable = await call(origin, 'failed')
    expect(unavailable.status).toBe(503)
    expect(await unavailable.text()).not.toContain('private authority failure')
    expect(unavailable.headers.has('set-cookie')).toBe(false)
    await writeFile(join(directory, 'end.cjs'), `exports.endDocumentPortalSession = async request => {
      if (request.url !== 'https://portal.example.invalid/api/documents/session/end' ||
          request.headers.get('cookie') !== '__Host-antifraud-documents=fixture' ||
          request.headers.has('authorization')) return new Response(null, {status:400})
      return new Response(null, {status:204,headers:{'set-cookie':'__Host-antifraud-documents=; Path=/; Secure; Max-Age=0'}})
    }`)
    vi.stubEnv('ANTIFRAUD_DOCUMENT_SESSION_MODULE', join(directory, 'end.cjs'))
    const endResponse = await end(new Request('http://next-internal:8080/api/documents/session/end', {
      method:'POST', headers:{origin,host:'portal.example.invalid',cookie:'__Host-antifraud-documents=fixture',authorization:'Bearer ignored'},
    }))
    expect(endResponse.status).toBe(204)
    expect(endResponse.headers.get('set-cookie')).toContain('Max-Age=0')
  } finally {
    await rm(directory, {recursive:true,force:true})
  }
})

test('loads the private packaged module only for an explicitly configured Node runtime', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'antifraud-packaged-authority-'))
  const cwd = vi.spyOn(process, 'cwd').mockReturnValue(directory)
  try {
    const call = () => POST(new Request(origin + '/api/documents/session', {
      method: 'POST', headers: {origin, host: 'portal.example.invalid', authorization: 'Bearer approved'},
    }))
    vi.stubEnv('ANTIFRAUD_DOCUMENT_PORTAL_ORIGIN', origin)
    vi.stubEnv('ANTIFRAUD_DOCUMENT_SESSION_MODULE', 'packaged')
    vi.stubEnv('NEXT_RUNTIME', 'edge')
    await register()
    expect(process.env.ANTIFRAUD_DOCUMENT_SESSION_MODULE).toBe('packaged')
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    await register()
    const entry = join(directory, 'private-document-authority.cjs')
    expect(process.env.ANTIFRAUD_DOCUMENT_SESSION_MODULE).toBe(entry)
    const missing = await call()
    expect(missing.status).toBe(503)
    expect(missing.headers.has('set-cookie')).toBe(false)
    await writeFile(entry, "exports.exchangeDocumentPortalSession = async () => new Response(null, {status:204})")
    expect((await call()).status).toBe(204)

    vi.stubEnv('ANTIFRAUD_DOCUMENT_SESSION_MODULE', join(directory, 'mounted.cjs'))
    await register()
    expect(process.env.ANTIFRAUD_DOCUMENT_SESSION_MODULE).toBe(join(directory, 'mounted.cjs'))
  } finally {
    cwd.mockRestore()
    await rm(directory, {recursive:true,force:true})
  }
})
