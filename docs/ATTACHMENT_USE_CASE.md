# Professional attachment use case

The authenticated actor prerequisite is defined in
[`BETA_FIREBASE_AUTH.md`](BETA_FIREBASE_AUTH.md). Google login authenticates the
employee but does not grant document retrieval, review, issuer or signing
authority.

The professional panel presents Schema.org `DigitalDocument` and `MediaObject`
records. It never presents or serializes a FHIR `DocumentReference`.

PDF, spreadsheet, Word, image, video and any other media type permitted by the
server policy travels in DIDComm `attachments[]`. Bounded files may be inline;
confidential files use authorized links plus multihash. The UI displays media
type, exact size, CID/digest, sender, purpose and delivery state without
granting access from browser state.

## Communication batches and clinical attachments

The browser calls its backend for frontend (BFF). Personal and Professional
reuse the same framework-independent handlers where the authorization and
operation match. A virtual BFF in tests can mount those handlers with test
session and transport adapters. The portal supplies its own trusted session
and permissions. Private index operations travel from the BFF or an
authorized client to the Gateway in an encrypted DIDComm message over HTTPS
POST. A browser download can use GET at the BFF boundary.

The Antifraud message body is a JSON:API primary document. Its `data[]`
holds one or more ordered Communications. Each Communication can carry
text and refer to its own file through `relationships.attachments.data[]`.
The original file, or its protected locator with a multihash, travels in
the encrypted DIDComm message's top-level `attachments[]`. A separate
operation attachment can describe index work. Its logical `GET` is an
operation in the message sent over HTTPS POST to the Gateway.

For example, a message can deliver an iCalendar appointment (`.ics`,
`text/calendar`) without filing it in the recipient's index. Filing is a
separate index operation with its own permission. In the SOS clinical
profile, the `Communication.payload.contentAttachment` contains an inner
FHIR Bundle. The `Appointment` describes the event and the linked
`DocumentReference.content[].attachment` carries the same `.ics` file.
The Antifraud document remains a Schema.org record with a DIDComm attachment.

The proposed shared server-side transformer at the interoperability
boundary must preserve the exact original bytes, media type, digest, version,
issuer and provenance for authorized exchanges. The browser uses the same
BFF handlers where the portal contracts match. The FHIR appointment attachment
profile has local tests. A full exchange of the same ICS across both data
spaces still needs composed acceptance.

See the [Gateway transport and acceptance contract](https://github.com/antifraudservices/antifraud-gw-node-ts/blob/main/docs/DOCUMENT_PRODUCT_ACCEPTANCE.md#hl7-fhir-attachment-compatibility)
for the canonical field mapping and current evidence.

Implementation and acceptance belong to
[GitHub issue #1](https://github.com/antifraudservices/antifraud-professional-nextjs/issues/1).


## Registered invoice downloads

The document session module can export
`resolveInvoiceCommunication(cookie, gatewayAccessToken)`. The BFF uses that
server-owned resolver for invoice proof, verified original and payment
receipt reads. It checks the portal session before and after the SDK call.
Without registered custody for that session the request is unavailable.
The browser opens the same-origin download for the exact verified version.
The BFF sends encrypted POST to the Gateway and returns only the authorized
bytes or a minimal proof summary. Unsigned draft downloads and the index
listing retain their existing behavior.
