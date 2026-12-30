// Flow contract: the portal accepts a same-origin POST and delegates its Firebase exchange only to the installed authority. A missing authority, a foreign origin or a runtime failure never returns a session cookie.
import {mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach, expect, test, vi} from 'vitest'
import {POST} from '../app/api/documents/session/route'

const origin = 'https://portal.example.invalid'
afterEach(() => vi.unstubAllEnvs())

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
  } finally {
    await rm(directory, {recursive:true,force:true})
  }
})
