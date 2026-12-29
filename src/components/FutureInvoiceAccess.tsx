'use client'

import {StandingInvoiceAccessWorkspace, type StandingInvoiceRules} from 'antifraud-portal-components-react'

const endpoint = '/api/documents/standing-invoices'

export function FutureInvoiceAccess({artifactId}: {artifactId: string}) {
  return <StandingInvoiceAccessWorkspace actions={{
    async read() {
      const query = new URLSearchParams({invoice: artifactId})
      const response = await fetch(endpoint + '?' + query.toString(), {cache: 'no-store'})
      const result = await response.json() as StandingInvoiceRules
      if (!response.ok || !Array.isArray(result.entries) || !Array.isArray(result.recipients)) throw new Error('Permissions unavailable.')
      return result
    },
    async change(intent) {
      const response = await fetch(endpoint, {
        method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({...intent, artifactId}),
      })
      if (response.status !== (intent.action === 'authorize' ? 201 : 204)) throw new Error('Permission change unavailable.')
    },
  }} />
}
