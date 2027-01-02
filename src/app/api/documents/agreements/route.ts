import {isAbsolute} from 'node:path'
import {createAgreementApprovalRoute, type AgreementPortalSession} from 'antifraud-sdk-node-ts'

export const runtime = 'nodejs'

async function agreementApproval(request: Request): Promise<Response> {
  const portalOrigin = process.env.ANTIFRAUD_DOCUMENT_PORTAL_ORIGIN
  const gatewayEndpoint = process.env.ANTIFRAUD_DOCUMENT_GATEWAY_ORIGIN
  const modulePath = process.env.ANTIFRAUD_DOCUMENT_SESSION_MODULE
  const unavailable = () => Response.json({error: 'Agreement approval is unavailable on this portal.'}, {
    status: 503, headers: {'cache-control': 'no-store'},
  })
  if (!portalOrigin || !gatewayEndpoint || !modulePath || !isAbsolute(modulePath) || !modulePath.endsWith('.cjs')) return unavailable()
  try {
    const requireFromServer = process.getBuiltinModule('node:module')?.createRequire(modulePath)
    const source = requireFromServer?.(modulePath) as {
      resolveDocumentSession?: (cookie: string) => Promise<AgreementPortalSession | undefined>
    }
    if (typeof source?.resolveDocumentSession !== 'function') return unavailable()
    return await createAgreementApprovalRoute({
      portalOrigin, gatewayEndpoint,
      async resolveSession(cookie) {
        const session = await source.resolveDocumentSession?.(cookie)
        return session?.agreementCommunication ? session : undefined
      },
      allowLoopbackTest: process.env.NODE_ENV !== 'production' && process.env.ANTIFRAUD_DOCUMENT_LOOPBACK_TEST === 'true',
    })(request)
  } catch {
    return unavailable()
  }
}

export const GET = agreementApproval
export const POST = agreementApproval
