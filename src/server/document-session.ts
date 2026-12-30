import {isAbsolute} from 'node:path'

export async function handleDocumentSession(request: Request, action: 'start' | 'end'): Promise<Response> {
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
      endDocumentPortalSession?: (request: Request) => Promise<Response>
    } | undefined
    const operation = action === 'end' ? authority?.endDocumentPortalSession : authority?.exchangeDocumentPortalSession
    if (typeof operation !== 'function') return empty(503)
    // Next can construct request.url from the internal listener behind a proxy.
    const headers = new Headers({origin: portalOrigin})
    const header = action === 'end' ? 'cookie' : 'authorization'
    const value = request.headers.get(header)
    if (value) headers.set(header, value)
    const path = action === 'end' ? '/api/documents/session/end' : '/api/documents/session'
    return await operation(new Request(new URL(path, configured), {
      method: 'POST', headers,
    }))
  } catch {
    return empty(503)
  }
}
