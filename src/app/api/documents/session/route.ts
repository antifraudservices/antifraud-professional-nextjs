import {isAbsolute} from 'node:path'

export const runtime = 'nodejs'

export async function POST(request: Request): Promise<Response> {
  const portalOrigin = process.env.ANTIFRAUD_DOCUMENT_PORTAL_ORIGIN
  const modulePath = process.env.ANTIFRAUD_DOCUMENT_SESSION_MODULE
  const empty = (status: number) => new Response(null, {
    status, headers: {'cache-control': 'no-store'},
  })
  if (!portalOrigin || !modulePath || !isAbsolute(modulePath) || !modulePath.endsWith('.cjs')) return empty(503)

  try {
    const configured = new URL(portalOrigin)
    if (configured.origin !== portalOrigin) return empty(503)
    if (request.headers.get('host') !== configured.host || request.headers.get('origin') !== portalOrigin) return empty(403)
    const requireFromServer = process.getBuiltinModule('node:module')?.createRequire(modulePath)
    const authority = requireFromServer?.(modulePath) as {
      exchangeDocumentPortalSession?: (request: Request) => Promise<Response>
    } | undefined
    if (typeof authority?.exchangeDocumentPortalSession !== 'function') return empty(503)
    // Next can construct request.url from the internal listener behind a proxy.
    const headers = new Headers({origin: portalOrigin})
    const authorization = request.headers.get('authorization')
    if (authorization) headers.set('authorization', authorization)
    return await authority.exchangeDocumentPortalSession(new Request(new URL('/api/documents/session', configured), {
      method: 'POST', headers,
    }))
  } catch {
    return empty(503)
  }
}
