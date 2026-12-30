// Flow contract: a Google sign-in opens only this portal's server session, keeps the Firebase token in memory and reports approval only after the server accepts it.
import {cleanup, fireEvent, render, screen} from '@testing-library/react'
import {afterEach, expect, test, vi} from 'vitest'
import {DocumentSignIn} from './DocumentSignIn'

const firebase = vi.hoisted(() => ({
  initializeApp: vi.fn(() => ({})),
  getApps: vi.fn(() => []),
  initializeAuth: vi.fn(() => ({})),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(async () => undefined),
  inMemoryPersistence: {},
  browserPopupRedirectResolver: {},
}))
vi.mock('firebase/app', () => firebase)
vi.mock('firebase/auth', () => ({...firebase, GoogleAuthProvider: class {}}))

const config = {
  apiKey: 'synthetic',
  authDomain: 'test.firebaseapp.com',
  appId: 'synthetic-app',
  projectId: 'demo-antifraud',
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  firebase.signOut.mockClear()
})

test.each([
  [204, 'Document session started.'],
  [403, 'This account does not have document access.'],
  [503, 'Document sign-in is temporarily unavailable.'],
])('shows the outcome of the server exchange (%s)', async (status, message) => {
  const getIdToken = vi.fn(async () => 'synthetic-token')
  firebase.signInWithPopup.mockResolvedValue({user: {getIdToken}})
  const exchange = vi.fn(async () => new Response(null, {status}))
  vi.stubGlobal('fetch', exchange)

  render(<DocumentSignIn config={config}/>)
  fireEvent.click(screen.getByRole('button', {name: 'Sign in with Google'}))
  expect(await screen.findByText(message)).toBe(screen.getByRole('status'))
  expect(firebase.initializeAuth).toHaveBeenCalledWith(
    expect.anything(), expect.objectContaining({persistence: firebase.inMemoryPersistence}),
  )
  expect(exchange).toHaveBeenCalledExactlyOnceWith('/api/documents/session', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: {Authorization: 'Bearer synthetic-token'},
  })
  expect(firebase.signOut).toHaveBeenCalledOnce()
})

test('does not show the sign-in option without a configured Firebase web app', () => {
  render(<DocumentSignIn/>)
  expect(screen.queryByRole('button', {name: 'Sign in with Google'})).toBeNull()
})
