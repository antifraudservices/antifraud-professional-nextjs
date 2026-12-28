'use client'

import {useState} from 'react'
import {AgreementApprovalPanel, type AgreementApprovalProgress, type AgreementInvitationItem, type AgreementReviewSummary} from 'antifraud-portal-components-react'

type InboxPage = Readonly<{entries: readonly AgreementInvitationItem[]; nextCursor?: string; canPublishInvitations?: true}>
type Review = AgreementReviewSummary & Readonly<{reviewBinding: string}>
const endpoint = '/api/documents/agreements'

export function AgreementApprovalWorkspace() {
  const [version, setVersion] = useState('')
  const [review, setReview] = useState<Review>()
  const [confirmed, setConfirmed] = useState(false)
  const [inbox, setInbox] = useState<InboxPage>()
  const [receipt, setReceipt] = useState<AgreementApprovalProgress>()
  const [publishedVersion, setPublishedVersion] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  function reset() {
    setReview(undefined)
    setReceipt(undefined)
    setPublishedVersion(undefined)
    setConfirmed(false)
    setError(undefined)
  }

  async function listAgreements(after?: string) {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      const response = await fetch(endpoint + '?inbox=1' + (after ? '&after=' + encodeURIComponent(after) : ''), {cache: 'no-store'})
      if (!response.ok) throw new Error('Agreement invitations unavailable.')
      const page = await response.json() as InboxPage
      setInbox(previous => {
        if (!after || !previous) return page
        const entries = new Map([...previous.entries, ...page.entries].map(entry => [entry.manifestVersion, entry]))
        return {...page, entries: [...entries.values()]}
      })
    } catch {
      setError('Your agreements could not be loaded.')
    } finally {
      setBusy(false)
    }
  }

  async function loadReview(requestedVersion = version) {
    if (busy) return
    reset()
    setBusy(true)
    const selected = requestedVersion.trim()
    setVersion(selected)
    const url = endpoint + '?version=' + encodeURIComponent(selected)
    try {
      const response = await fetch(url, {cache: 'no-store'})
      if (!response.ok) {
        setError(response.status === 409 ? 'This signing step is not available yet.' : 'This agreement could not be opened.')
        return
      }
      const received = await response.json() as Omit<Review, 'originalHref'>
      if (received.manifestVersion !== selected) throw new Error('Unexpected agreement version.')
      setReview({...received, originalHref: url + '&original=1'})
    } catch {
      setError('This agreement could not be opened.')
    } finally {
      setBusy(false)
    }
  }

  async function publishInvitations(manifestVersion: string) {
    if (busy || !inbox?.canPublishInvitations) return
    setBusy(true)
    setError(undefined)
    setPublishedVersion(undefined)
    try {
      const response = await fetch(endpoint + '?action=publish-invitations', {
        method: 'POST', cache: 'no-store', headers: {'content-type': 'application/json'},
        body: JSON.stringify({manifestVersion}),
      })
      if (!response.ok) throw new Error('Agreement invitations were not published.')
      const receipt = await response.json()
      if (receipt.manifestVersion !== manifestVersion || receipt.status !== 'published') {
        throw new Error('Unexpected agreement publication receipt.')
      }
      setPublishedVersion(manifestVersion)
    } catch {
      setError('Signing invitations could not be published for this version.')
    } finally {
      setBusy(false)
    }
  }

  async function approve() {
    if (!review?.walletAvailable || !confirmed || busy || receipt) return
    setError(undefined)
    setBusy(true)
    const {manifestVersion, reviewBinding} = review
    try {
      const response = await fetch(endpoint, {method: 'POST', cache: 'no-store', headers: {'content-type': 'application/json'},
        body: JSON.stringify({manifestVersion, reviewBinding})})
      if (!response.ok) {
        setConfirmed(false)
        if (response.status === 409) {
          setReview(undefined)
          setError('Review the current signing request again.')
        } else setError('The wallet approval could not be completed.')
        return
      }
      const result = await response.json() as AgreementApprovalProgress & {manifestVersion: string}
      if (result.manifestVersion !== manifestVersion) throw new Error('Unexpected approval receipt.')
      setReceipt(result)
      setInbox(previous => previous && {...previous, entries: previous.entries.map(item =>
        item.manifestVersion === result.manifestVersion
          ? {...item, status: result.status === 'complete' ? 'complete' : 'signed'}
          : item)})
    } catch {
      setConfirmed(false)
      setError('The wallet approval could not be completed.')
    } finally {
      setBusy(false)
    }
  }

  const panelInbox = {
    ...inbox, onReload: () => void listAgreements(), onMore: () => void listAgreements(inbox?.nextCursor),
    onOpen: (selected: string) => void loadReview(selected),
    offlineHref: (selected: string, format?: 'proof-annex', paper?: 'letter') => endpoint + '?' + new URLSearchParams({
      offline: '1', version: selected, ...(format ? {format} : {}), ...(paper ? {paper} : {}),
    }),
    onPublish: (selected: string) => void publishInvitations(selected),
    ...(publishedVersion ? {publishedVersion} : {}),
  }

  return <AgreementApprovalPanel version={version} onVersionChange={value => {setVersion(value); reset()}}
    inbox={panelInbox}
    onReview={() => void loadReview()} onApprove={() => void approve()} onConfirmed={setConfirmed}
    confirmed={confirmed} busy={busy} {...(review ? {review} : {})} {...(receipt ? {receipt} : {})} {...(error ? {error} : {})} />
}
