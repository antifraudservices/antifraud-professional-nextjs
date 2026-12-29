'use client'

import {useState} from 'react'
import {EducationBookletPanel, type EducationBookletListItem} from 'antifraud-portal-components-react'

type Page = Readonly<{entries: readonly EducationBookletListItem[]; nextCursor?: string}>
const endpoint = '/api/documents/education-booklets'

export function EducationBookletWorkspace() {
  const [page, setPage] = useState<Page>()
  const [selected, setSelected] = useState<readonly string[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{message: string; error?: true}>()

  async function load(after?: string) {
    if (busy) return
    setBusy(true)
    setNotice(undefined)
    if (!after) {
      setSelected([])
      setPage(undefined)
    }
    try {
      const result = await fetch(endpoint + (after ? '?after=' + encodeURIComponent(after) : ''), {cache: 'no-store'})
      if (!result.ok) throw new Error('Education collection unavailable.')
      const received = await result.json() as Page
      setPage(previous => {
        if (!after || !previous) return received
        return {...received, entries: [...new Map([...previous.entries, ...received.entries]
          .map(item => [item.credentialVersion, item])).values()]}
      })
    } catch {
      setNotice({message: 'Your education credentials could not be loaded.', error: true})
    } finally {
      setBusy(false)
    }
  }

  async function download(printable = false, paper?: 'letter') {
    if (busy || !selected.length) return
    setNotice(undefined)
    setBusy(true)
    try {
      const query = printable ? '?' + new URLSearchParams({format: 'proof-annex', ...(paper ? {paper} : {})}) : ''
      const response = await fetch(endpoint + query, {method: 'POST', cache: 'no-store',
        headers: {'content-type': 'application/json'}, body: JSON.stringify({credentialVersions: selected})})
      const mediaType = printable ? 'application/pdf' : 'application/vnd.antifraud.education-booklet+json'
      if (!response.ok || response.headers.get('content-type') !== mediaType) {
        throw new Error('Education booklet unavailable.')
      }
      const address = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = address
      link.download = printable ? 'education-booklet-annex.pdf' : 'education-booklet.json'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(address), 1000)
      setNotice({message: printable ? 'Printable annex download started.' : 'Booklet download started.'})
    } catch {
      setNotice({message: printable ? 'The printable annex could not be downloaded.' : 'The selected credentials could not be downloaded.', error: true})
    } finally {
      setBusy(false)
    }
  }

  return <EducationBookletPanel selected={selected} busy={busy}
    {...(page ? {items: page.entries, hasMore: !!page.nextCursor} : {})} {...notice}
    onLoad={() => void load()} onMore={() => void load(page?.nextCursor)}
    onToggle={(version, chosen) => setSelected(previous => chosen
      ? [...new Set([...previous, version])].slice(0, 16)
      : previous.filter(item => item !== version))}
    onDownload={() => void download()} onDownloadAnnex={() => void download(true)}
    onDownloadLetterAnnex={() => void download(true, 'letter')} />
}
