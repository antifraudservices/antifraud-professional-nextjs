'use client'

import {useCallback, useEffect, useId, useState, type FormEvent} from 'react'
import {FutureInvoiceAccess} from './FutureInvoiceAccess'

type Recipient = Readonly<{reference: string; label: string}>
type Disclosure = Readonly<{id: string; expiresAt: number; recipientLabel: string}>
type SharingIntent = Readonly<{action: 'share'; recipientReference: string; durationHours: number}>
  | Readonly<{action: 'revoke'; disclosureId: string}>

export function InvoiceAccessPanel({artifactId}: {artifactId: string}) {
  const field = useId()
  const [recipients, setRecipients] = useState<readonly Recipient[]>([])
  const [recipientReference, setRecipientReference] = useState('')
  const [durationHours, setDurationHours] = useState(24)
  const [entries, setEntries] = useState<readonly Disclosure[]>()
  const [cursor, setCursor] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [loadError, setLoadError] = useState('')

  const loadEntries = useCallback(async (signal?: AbortSignal, after?: string) => {
    const params = new URLSearchParams({shareFor: artifactId})
    if (after) params.set('cursor', after)
    try {
      const response = await fetch('/api/documents/intake?' + params.toString(), {cache: 'no-store', signal})
      const result = await response.json() as {entries?: readonly Disclosure[]; nextCursor?: string}
      if (signal?.aborted) return
      if (!response.ok || !Array.isArray(result.entries)) throw new Error('Sharing list failed.')
      const next = result.entries
      setEntries(previous => after ? [...(previous ?? []), ...next] : next)
      setCursor(result.nextCursor)
      setLoadError('')
    } catch {
      if (!signal?.aborted) setLoadError('Current access could not be loaded.')
    }
  }, [artifactId])

  useEffect(() => {
    const controller = new AbortController()
    async function loadRecipients() {
      try {
        const response = await fetch('/api/documents/intake?accountants=1', {cache: 'no-store', signal: controller.signal})
        const body = await response.json() as {recipients?: readonly Recipient[]}
        if (controller.signal.aborted) return
        if (!response.ok || !Array.isArray(body.recipients)) throw new Error('Accounting connections failed.')
        setRecipients(body.recipients)
        setRecipientReference(body.recipients[0]?.reference ?? '')
      } catch {
        if (!controller.signal.aborted) setMessage('Accounting connections could not be loaded.')
      }
    }
    void loadRecipients()
    void loadEntries(controller.signal)
    return () => controller.abort()
  }, [loadEntries])

  async function change(intent: SharingIntent) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/documents/intake', {
        method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({...intent, artifactId}),
      })
      if (response.status !== (intent.action === 'share' ? 201 : 204)) {
        const result = await response.json() as {error?: string}
        setMessage(result.error ?? 'The access change could not be confirmed.')
        return
      }
      await loadEntries()
      setMessage(intent.action === 'share' ? 'Invoice shared.' : 'Access withdrawn.')
    } catch {
      setMessage('The access change could not be confirmed.')
    } finally {
      setBusy(false)
    }
  }

  function share(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (recipientReference) void change({action: 'share', recipientReference, durationHours})
  }

  return <section aria-label="Accounting access" aria-busy={busy}>
    <h3>Accounting access</h3>
    <p>Invoice <code style={{overflowWrap: 'anywhere'}}>{artifactId}</code></p>
    {recipients.length ? <form onSubmit={share}>
      <label htmlFor={field + '-connection'}>Accounting connection</label>{' '}
      <select id={field + '-connection'} value={recipientReference} disabled={busy}
        onChange={event => setRecipientReference(event.currentTarget.value)}>
        {recipients.map(recipient => <option key={recipient.reference} value={recipient.reference}>{recipient.label}</option>)}
      </select>{' '}
      <label htmlFor={field + '-duration'}>Access duration</label>{' '}
      <select id={field + '-duration'} value={durationHours} disabled={busy}
        onChange={event => setDurationHours(Number(event.currentTarget.value))}>
        <option value={1}>1 hour</option><option value={24}>1 day</option><option value={168}>7 days</option>
      </select>{' '}
      <button type="submit" disabled={!recipientReference || busy}>Share invoice</button>
    </form> : null}
    {entries?.length === 0 ? <p>No active access grants.</p> : null}
    {entries?.length ? <ul>
      {entries.map(entry => <li key={entry.id}>
        {entry.recipientLabel} · Until <time dateTime={new Date(entry.expiresAt).toISOString()}>
          {new Date(entry.expiresAt).toLocaleString()}
        </time>{' '}
        <button type="button" disabled={busy} onClick={() => void change({action: 'revoke', disclosureId: entry.id})}>Withdraw access</button>
      </li>)}
    </ul> : null}
    {cursor ? <button type="button" disabled={busy} onClick={() => void loadEntries(undefined, cursor)}>Load more access grants</button> : null}
    <FutureInvoiceAccess key={artifactId} artifactId={artifactId} />
    <p role="status">{message}</p>
    {loadError ? <p role="alert">{loadError}</p> : null}
  </section>
}
