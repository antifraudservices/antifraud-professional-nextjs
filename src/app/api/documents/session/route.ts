import {isAbsolute} from 'node:path'

export const runtime = 'nodejs'

export async function POST(request: Request): Promise<Response> {
  const portalOrigin = process.env.ANTIFRAUD_DOCUMENT_PORTAL_ORIGIN
  const modulePath = process.env.ANTIFRAUD_DOCUMENT_SESSION_MODULE
  const empty = (status: number) => new Response(null, {
    status, headers: {'cache-control': 'no-store'},
  })
  if (!portalOrigin || !modulePath || !isAbsolute(modulePath) || !modulePath.endsWith('.cjs')) return empty(503)
  if (new URL(request.url).origin !== portalOrigin || request.headers.get('origin') !== portalOrigin) return empty(403)

  try {
    const requireFromServer = process.getBuiltinModule('node:module')?.createRequire(modulePath)
    const authority = requireFromServer?.(modulePath) as {
      exchangeDocumentPortalSession?: (request: Request) => Promise<Response>
    } | undefined
    if (typeof authority?.exchangeDocumentPortalSession !== 'function') return empty(503)
    return await authority.exchangeDocumentPortalSession(request)
  } catch {
    return empty(503)
  }
}
