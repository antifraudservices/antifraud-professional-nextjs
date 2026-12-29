'use client'

import {InvoiceProofCheck} from './InvoiceProofCheck'
import {InvoiceAccessPanel} from './InvoiceAccessPanel'
import {useId, useState, type FormEvent} from 'react'

type SavedInvoice = Readonly<{artifactId: string; mediaType: string; origin: 'uploaded' | 'linked'}>

export function InvoiceIntakeForm() {
  const field = useId()
  const [file, setFile] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [artifactId, setArtifactId] = useState('')
  const [saved, setSaved] = useState<readonly SavedInvoice[]>()
  const [cursor, setCursor] = useState<string>()
  const [loading, setLoading] = useState(false)
  const [listMessage, setListMessage] = useState('')
  const [managedArtifact, setManagedArtifact] = useState<string>()

  async function loadInvoices(after?: string) {
    setLoading(true)
    setListMessage('')
    try {
      const path = '/api/documents/intake' + (after ? '?cursor=' + encodeURIComponent(after) : '')
      const response = await fetch(path, {cache: 'no-store'})
      const result = await response.json() as {entries?: readonly SavedInvoice[]; nextCursor?: string; error?: string}
      if (!response.ok || !Array.isArray(result.entries)) {
        setListMessage(result.error ?? 'Saved invoices could not be loaded.')
        return
      }
      const entries = result.entries
      setSaved(previous => after ? [...(previous ?? []), ...entries] : entries)
      setCursor(result.nextCursor)
    } catch {
      setListMessage('Saved invoices could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file || busy) return
    const xml = file.type === 'application/xml' || file.type === 'text/xml' || /\.xml$/iu.test(file.name)
    const mediaType = xml ? 'application/xml' : 'application/pdf'
    setBusy(true)
    setArtifactId('')
    setMessage('Saving the original…')
    try {
      const response = await fetch('/api/documents/intake', {method: 'POST', headers: {'content-type': mediaType}, body: file})
      const result = await response.json() as {artifactId?: string; error?: string}
      if (response.status !== 201 || !result.artifactId) {
        setMessage(result.error ?? 'The original could not be confirmed.')
        return
      }
      setArtifactId(result.artifactId)
      setMessage('Original saved. File integrity verified.')
      if (saved) void loadInvoices()
    } catch {
      setMessage('The original could not be confirmed.')
    } finally {
      setBusy(false)
    }
  }

  return <>
  <form onSubmit={submit} aria-busy={busy}>
    <label htmlFor={field}>Invoice file</label>{' '}
    <input id={field} type="file" accept=".pdf,.xml,application/pdf,application/xml" disabled={busy}
      onChange={event => {setFile(event.currentTarget.files?.[0]); setMessage(''); setArtifactId('')}}/>
    <button type="submit" disabled={!file || busy}>Add invoice</button>
    <p role="status">{message}</p>
    {artifactId ? <p>Original reference <code style={{overflowWrap: 'anywhere'}}>{artifactId}</code></p> : null}
  </form>
  <LinkedInvoiceForm onSaved={() => { if (saved) void loadInvoices() }}/>
  <section aria-label="Saved invoices" aria-busy={loading}>
    <button type="button" disabled={loading} onClick={() => void loadInvoices()}>View saved invoices</button>
    <p role="status">{listMessage}</p>
    {saved?.length === 0 ? <p>No saved invoices.</p> : null}
    {saved?.length ? <ul>
      {saved.map(invoice => <li key={invoice.artifactId}>
        <a href={'/api/documents/intake?artifactId=' + encodeURIComponent(invoice.artifactId)}>
          {invoice.mediaType === 'application/pdf' ? 'Download PDF invoice' : 'Download XML invoice'}
        </a>{' · '}{invoice.origin === 'linked' ? 'Provider original' : 'Uploaded original'}{' '}
        <code style={{overflowWrap: 'anywhere'}}>{invoice.artifactId}</code>{' '}
        <button type="button" onClick={() => setManagedArtifact(invoice.artifactId)}>Manage access</button>{' '}
        <InvoiceProofCheck artifactId={invoice.artifactId}/>
      </li>)}
    </ul> : null}
    {cursor ? <button type="button" disabled={loading} onClick={() => void loadInvoices(cursor)}>Load more invoices</button> : null}
  </section>
  {managedArtifact ? <InvoiceAccessPanel key={managedArtifact} artifactId={managedArtifact}/> : null}
  </>
}

type ProviderChoice = Readonly<{reference: string; label: string}>

function LinkedInvoiceForm({onSaved}: {onSaved(): void}) {
  const field = useId()
  const [providers, setProviders] = useState<readonly ProviderChoice[]>()
  const [providerReference, setProviderReference] = useState('')
  const [documentReference, setDocumentReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  async function open() {
    setBusy(true)
    setStatus('')
    try {
      const response = await fetch('/api/documents/intake?providers=1', {cache: 'no-store'})
      const result = await response.json() as {providers?: readonly ProviderChoice[]; error?: string}
      if (!response.ok || !Array.isArray(result.providers)) {
        setStatus(result.error ?? 'Provider connections could not be loaded.')
        return
      }
      setProviders(result.providers)
      setProviderReference(result.providers[0]?.reference ?? '')
    } catch {
      setStatus('Provider connections could not be loaded.')
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !providerReference || !documentReference.trim()) return
    setBusy(true)
    setStatus('Checking the provider original…')
    try {
      const response = await fetch('/api/documents/intake', {
        method: 'POST', headers: {'content-type': 'application/json'},
        body: JSON.stringify({providerReference, documentReference: documentReference.trim()}),
      })
      const result = await response.json() as {entry?: {artifactId?: string}; error?: string}
      if (response.status !== 201 || !result.entry?.artifactId) {
        setStatus(result.error ?? 'The provider invoice could not be saved.')
        return
      }
      setStatus('Provider invoice saved.')
      setDocumentReference('')
      onSaved()
    } catch {
      setStatus('The provider invoice could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  return <section aria-label="Link a provider invoice" aria-busy={busy}>
    <button type="button" onClick={() => void open()} disabled={busy}>Link a provider invoice</button>
    {providers?.length === 0 ? <p>No provider connections are available.</p> : null}
    {providers?.length ? <form onSubmit={submit}>
      <label htmlFor={field + '-provider'}>Provider connection</label>{' '}
      <select id={field + '-provider'} value={providerReference} disabled={busy} onChange={event => setProviderReference(event.currentTarget.value)}>
        {providers.map(provider => <option key={provider.reference} value={provider.reference}>{provider.label}</option>)}
      </select>{' '}
      <label htmlFor={field + '-reference'}>Provider invoice reference</label>{' '}
      <input id={field + '-reference'} value={documentReference} maxLength={128} disabled={busy}
        onChange={event => setDocumentReference(event.currentTarget.value)}/>{' '}
      <button type="submit" disabled={busy || !providerReference || !documentReference.trim()}>Save linked invoice</button>
    </form> : null}
    <p role="status">{status}</p>
  </section>
}
