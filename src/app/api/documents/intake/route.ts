import {isAbsolute} from 'node:path'
import {createInvoiceIntakeRoute} from '../../../../server/invoice-intake'

export const runtime = 'nodejs'

async function documentIntake(request: Request): Promise<Response> {
  const portalOrigin = process.env.ANTIFRAUD_DOCUMENT_PORTAL_ORIGIN
  const gatewayEndpoint = process.env.ANTIFRAUD_DOCUMENT_GATEWAY_ORIGIN
  const modulePath = process.env.ANTIFRAUD_DOCUMENT_SESSION_MODULE
  const unavailable = () => Response.json({error: 'Invoice intake is unavailable on this portal.'}, {
    status: 503, headers: {'cache-control': 'no-store'},
  })
  if (!portalOrigin || !gatewayEndpoint || !modulePath || !isAbsolute(modulePath) || !modulePath.endsWith('.cjs')) return unavailable()
  try {
    // This deployment module is outside the Next bundle and must resolve in the Node runtime.
    const requireFromServer = process.getBuiltinModule('node:module')?.createRequire(modulePath)
    type Configuration = Parameters<typeof createInvoiceIntakeRoute>[0]
    const module = requireFromServer?.(modulePath) as {
      resolveDocumentSession?: Configuration['resolveSession']
      resolveInvoiceCommunication?: Configuration['resolveInvoiceCommunication']
    }
    if (typeof module?.resolveDocumentSession !== 'function' ||
      (module.resolveInvoiceCommunication !== undefined && typeof module.resolveInvoiceCommunication !== 'function')) return unavailable()
    const allowLoopbackTest = process.env.NODE_ENV !== 'production'
      && process.env.ANTIFRAUD_DOCUMENT_LOOPBACK_TEST === 'true'
      && new URL(portalOrigin).hostname === '127.0.0.1'
      && new URL(gatewayEndpoint).hostname === '127.0.0.1'
    if (!module.resolveInvoiceCommunication && !allowLoopbackTest) return unavailable()
    const handler = createInvoiceIntakeRoute({
      portalOrigin, gatewayEndpoint, resolveSession: module.resolveDocumentSession,
      ...(module.resolveInvoiceCommunication ? {resolveInvoiceCommunication: module.resolveInvoiceCommunication} : {}),
      allowLoopbackTest,
    })
    return await handler(request)
  } catch {
    return unavailable()
  }
}

export const GET = documentIntake
export const POST = documentIntake
