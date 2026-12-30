import {handleDocumentSession} from '../../../../../server/document-session'

export const runtime = 'nodejs'

export function POST(request: Request) {
  return handleDocumentSession(request, 'end')
}
