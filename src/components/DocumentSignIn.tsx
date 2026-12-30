'use client'

import {useRef, useState} from 'react'
import {getApps, initializeApp} from 'firebase/app'
import {
  browserPopupRedirectResolver, connectAuthEmulator, GoogleAuthProvider,
  inMemoryPersistence, initializeAuth, signInWithPopup, signOut, type Auth,
} from 'firebase/auth'

type SignInConfig = Readonly<{
  apiKey?: string
  authDomain?: string
  appId?: string
  projectId?: string
  emulatorOrigin?: string
}>

const publicConfig: SignInConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  emulatorOrigin: process.env.NEXT_PUBLIC_DOCUMENT_FIREBASE_AUTH_EMULATOR_ORIGIN,
}

const unavailable = 'Document sign-in is temporarily unavailable.'
const endUnavailable = 'Could not end the document session. Try again.'
const postOptions = {
  method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
} as const
let documentAuth: Auth | undefined

function getDocumentAuth(config: SignInConfig) {
  if (documentAuth) return documentAuth
  const {emulatorOrigin, ...options} = config
  if (emulatorOrigin && (!options.projectId?.startsWith('demo-')
    || !/^http:\/\/127\.0\.0\.1:\d+$/.test(emulatorOrigin) || window.location.hostname !== '127.0.0.1')) {
    throw new Error('Invalid local document authentication configuration.')
  }
  const name = 'antifraud-document-session'
  const app = getApps().find(application => application.name === name) ?? initializeApp(options, name)
  const auth = initializeAuth(app, {persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver})
  if (emulatorOrigin) connectAuthEmulator(auth, emulatorOrigin)
  documentAuth = auth
  return auth
}

export function DocumentSignIn({config = publicConfig, onSessionEnded}: Readonly<{
  config?: SignInConfig
  onSessionEnded?: () => void
}>) {
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  if (!config.apiKey || !config.authDomain || !config.appId || !config.projectId) return null

  async function updateSession(action: 'start' | 'end') {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setMessage('')
    let auth: Auth | undefined
    try {
      if (action === 'start') auth = getDocumentAuth(config)
      const login = auth && await signInWithPopup(auth, new GoogleAuthProvider())
      const ended = await fetch('/api/documents/session/end', postOptions)
      if (ended.status !== 204) {
        setMessage(endUnavailable)
        return
      }
      onSessionEnded?.()
      if (!login) {
        setMessage('Document session ended.')
        return
      }
      const token = await login.user.getIdToken()
      const response = await fetch('/api/documents/session', {
        ...postOptions,
        headers: {Authorization: 'Bearer ' + token},
      })
      if (response.status === 204) setMessage('Document session started.')
      else if (response.status === 403) setMessage('This account does not have document access.')
      else setMessage(unavailable)
    } catch {
      setMessage(action === 'end' ? endUnavailable : unavailable)
    } finally {
      await (auth && signOut(auth).catch(() => undefined))
      pending.current = false
      setBusy(false)
    }
  }

  return <div>
    <button type="button" onClick={() => updateSession('start')} disabled={busy}>Sign in with Google</button>{' '}
    <button type="button" onClick={() => updateSession('end')} disabled={busy}>Sign out of documents</button>
    <p role="status">{busy ? 'Updating document session…' : message}</p>
  </div>
}
