# Beta Firebase authentication handoff

This portal uses the shared `Antifraud Beta` Firebase project
(`project-f70afb24-dd73-4fb4-be5`) and its separately registered web app:

- display name: `Antifraud Professional Beta`;
- Firebase app ID: `1:982931712028:web:a81e1bec39bcbd685857d9`; and
- public portal origin: `https://professional-beta.antifraud.services`.

Firebase Authentication is common infrastructure for the four Beta portals,
but each portal has its own web-app registration and App Hosting backend. A
valid Firebase session authenticates the human only. It never grants employee,
organization, group, learner, evidence, wallet, issuer or signing authority.

## Required setup and proof

For a source deployment with a reviewed private authority, use the
Antifraud operations staging procedure. The isolated upload includes
`private-document-authority.cjs` and sets
`ANTIFRAUD_DOCUMENT_SESSION_MODULE=packaged` at runtime. Next retains the
module in the document routes' server output and resolves its absolute
path when the Node server starts. The bundle is the approved code for
this portal. Provide session keys and other credentials through the
deployment's runtime secret sources. The current local authority tests can
continue to provide an absolute module path.

Open Documents and choose "Sign in with Google". The portal keeps Firebase
credentials in browser memory during sign-in, exchanges the ID token by POST
for the server's host-only cookie, and clears the browser Firebase session.
The operation succeeds only with an approved document assignment.
The proxy preserves the original HTTP Host. The portal verifies it and the
browser Origin against the configured public origin before exchanging the
login. The internal Next listener address is excluded from that decision.
For local browser tests, set
`NEXT_PUBLIC_DOCUMENT_FIREBASE_AUTH_EMULATOR_ORIGIN` to the loopback emulator
origin and use a synthetic `demo-` project on `127.0.0.1`.

Local Chromium acceptance used the built portal, the Firebase emulator's
Google popup and the Gateway session authority backed by the Firestore
emulator. An unapproved account received HTTP 403 without a session cookie.
An approved account received HTTP 204 after session admission and Chromium
stored the Secure, HttpOnly, SameSite=Lax host-only cookie. The Firebase
browser credential was absent from local storage. Live Google login and
the deployed document authority require separate environment proof.

The same local Chromium run confirmed that "Sign out of documents" expired
the approved cookie and discarded the selected invoice and document panel
state. The Gateway's separate Firestore readback checked that the session's
existing admission ceased while a second admission remained usable.

- Enable Google in **Authentication > Sign-in method** and select
  `cto@antifraud.services` as the project support email.
- Authorize the generated Firebase domains, `localhost` and all four portal
  origins: `controller-beta.antifraud.services`,
  `professional-beta.antifraud.services`,
  `personal-beta.antifraud.services` and `social-demo.antifraud.services`.
  A Firebase authorized domain has no port. Use `http://localhost:<port>`;
  `127.0.0.1` is a different hostname. New Firebase projects do not add
  `localhost` automatically.
- Associate this web app with the professional App Hosting backend. Keep Test
  Network and Production disabled.
- Provide only the public browser values `NEXT_PUBLIC_FIREBASE_API_KEY`,
  `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`,
  `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`,
  `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` and
  `NEXT_PUBLIC_FIREBASE_APP_ID`.
- The BFF uses `FIREBASE_PROJECT_ID=project-f70afb24-dd73-4fb4-be5`,
  Application Default Credentials and Firebase Admin `verifyIdToken`; it must
  validate the exact issuer
  `https://securetoken.google.com/project-f70afb24-dd73-4fb4-be5` and audience
  `project-f70afb24-dd73-4fb4-be5` before applying separate assignment, group
  and capability policy.
- Local testing chooses either the Auth Emulator with synthetic users or live
  Google login with the real public config and `localhost`. Do not combine the
  two. Never download or commit a service-account JSON key.
- Preserve popup compatibility: use
  `Cross-Origin-Opener-Policy: same-origin-allow-popups` if needed and never a
  global `Cross-Origin-Embedder-Policy: require-corp`, which blocks Firebase's
  helper iframe and can appear as `auth/popup-closed-by-user`.
- Prove real local popup login, BFF verification, wrong issuer/audience
  rejection and authoritative reload; then repeat the browser-visible check on
  the final App Hosting/custom hostname.

The `antifraud.services` hostname is a portal origin. In Demo, Antifraud
Foundation is one bounded tenant of the gateway at
`host-beta.antifraud.services`; that does not grant authority over other
tenants. Its person-index services belong under `antifraud.online` and are
selected only from a verified HTTPS or `did:web` service binding resolved by
the trusted backend. React and the login email never choose an index host or
grant access to it.
