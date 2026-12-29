# Antifraud Professional use cases

Antifraud Professional is the white-label workspace for authorized staff acting
for a specific organization. This catalog covers the proposed exchange of
commercial documents through the Global Unified Data Index (GUDI) in Canada and
the United States. See [integration status and sandbox access](docs/EXTERNAL_INTEGRATIONS.md)
for provider-specific evidence and enrollment links.

| ID | Use case | Target outcome | Status |
| --- | --- | --- | --- |
| AFP-01 | Link a new organization invoice | An authorized employee links an issued or received invoice and its exact document version to the organization's index, then reads it back through the normal portal and gateway. | Planned |
| AFP-02 | Read a newly shared invoice from accounting or customer management software | An external application acting for an authorized accountant discovers an invoice added in Antifraud, reads permitted fields, and obtains the associated PDF only when the file grant permits it. | Planned |
| AFP-03 | Bring an invoice from accounting software into GUDI | An authorized connection reads the source invoice and original PDF where available. Antifraud links the provider company and invoice identifiers, preserves corrections and credit notes, and handles retries without duplicate entries. | Planned |
| AFP-04 | Create a draft supplier bill | The accountant reviews the shared invoice and explicitly creates a draft in the destination company. The source reference is retained for reconciliation and retry deduplication. | Planned, after AFP-02 |
| AFP-05 | Review shared evidence in veterinary software | A veterinarian opens the matching animal or client in Provet or ezyVet and reads the permitted veterinary summary, certificate or lot traceability. A billing employee sees only the permitted commercial material. | Vendor evaluation |
| AFP-06 | Exchange an animal or reproductive lot | The seller and buyer handle the commercial document in Antifraud. The sale of an animal can reference its accepted ownership transfer, while a lot shipment can reference its custody and veterinary evidence. Official movement status comes from the competent authority through the veterinary workflow. | Planned |
| AFP-07 | Receive healthcare billing from an electronic health record or payer | An authorized health integration brings a supported invoice and available source files into the applicable Antifraud exchange. A downstream accountant sees only allowed billing fields and files. Payer claims, adjudication and payment stay distinct. | Planned, health adapter dependent |
| AFP-08 | Preserve the original or a governed external invoice source | An authorized employee classifies an invoice, contract or other evidence in an approved section and retrieves the original version when its source and grant allow. | Planned |
| AFP-09 | Issue an organization-signed invoice | Link the applicable delivery or service acceptance records, sign the exact invoice manifest through governed organization custody, and let the buyer verify its original version and issuer proof. | Verified locally in the supplier browser with fixture enrollment and real ERPNext; live issuance source, enrollment and network acceptance pending |
| AFP-10 | Complete a multiparty signing journey | Each authorized party signs the same version. Verify independent proofs or explicit countersignature order. Share a digital or printed annex and test its complete proof set. | Planned, local proof lab exists |
| AFP-11 | Issue and verify education evidence in a booklet | An authorized institution issues a qualification or completion credential. Verify its structured credential or signed document; include it in a booklet while retaining the original and its proof. | Education profile partial, booklet and offline acceptance planned |
| AFP-12 | Review workforce evidence and prepare a holder-bound offer | The authorized employer or source issuer reviews training evidence for the exact employee and wallet binding. A separate issuer path would attest to active and ended employment periods. | Issuer decision and offer eligibility tested locally. Wallet handoff and employment history require composed acceptance. |

## Authorization and acceptance

A farm or other organization can collect documents received from suppliers,
professional advisers, authorities and insurers. The controller can authorize
a verified accounting firm to retrieve newly added purchase invoices under
a recurring rule and grant a legal firm access to a different document set.
Both grants are checked at the authoritative gateway. A hosted ERP client
must be bound to the exact firm and customer account. A locally installed
connector must be registered for the firm. Automatic retrieval uses a
separately approved service grant. Sending a new document to the client index
or posting an accounting entry requires its own authority.

The organization that controls the source index approves disclosure. The
recipient is the exact accounting firm or other organization, an eligible
employee or delegated role, and the registered external application. Resolve
active employment and assignment on the trusted server. The grant limits the
subject or document, actions, purpose and validity period. Listing invoice
metadata, downloading a PDF and writing a draft in a separate accounting system
are independent permissions. Brand, a selected employee role and an external
system's record identifier are inputs to the workflow, never authorization.

For AFP-02 and AFP-05, use synthetic records and verify these outcomes with the
actual external application:

1. Link a fresh source invoice through the normal portal, backend for frontend,
   high-level SDK and gateway. Read it back from the authoritative provider.
2. Open the selected customer, company or animal in the external system. Resolve
   its reference to the correct index and retrieve only the granted data.
3. Prove metadata-only access cannot download the PDF. With the file grant,
   retrieve the exact linked version and compare it with the source.
4. Verify denial for an unrelated firm, an employee outside the approved role,
   and a different customer in the same firm.
5. Revoke the grant or remove the role. Repeat with the existing connection and
   verify that new reads and downloads are denied. Record the actor, organization,
   client application, resource and outcome in the test evidence.

Use the governed Antifraud business-document representation and attachment
transport described in [the attachment use case](docs/ATTACHMENT_USE_CASE.md).
The Connect Health electronic health record integration is a reference for the
authorization and acceptance pattern. Veterinary evidence may remain with its
clinical provider. Commercial invoices and their permissions are Antifraud
business records.

## File an original in a private document section

In Documents, choose Find my document sections and open a section available
to the current session. Pick an allowed document type, enter a stable
reference, then upload the file or select an approved provider and enter its
file reference. Open the section again to download the exact version. A
changed provider file and a withdrawn assignment cannot supply the original.

The shared DocumentSectionPanel uses the same-origin section route and
Antifraud Gateway SDK in both portals. Authorized section classifications
come from the Gateway. The local browser exercise uses a synthetic agreement
section and signed fixture sessions with encrypted Firestore storage. The
approved production taxonomy, live enrollment and network acceptance remain
release gates.

## Confirm a delivery or service

In Documents, an authorized supplier can request acceptance using its
approved order reference. The recipient finds the request in the acceptance
inbox, downloads the exact original and confirms acceptance with the
enrolled wallet. The Gateway stores the acceptance for that version, which
a later invoice can reference.

## Review training evidence and hand it to the employee

In Work, the authorized issuer reviews addressed qualification evidence and
returns an issuer decision. Evidence preparation and issuer confirmation are
separate steps. For a care employer, Connect Health Professional can initiate
the configured workforce wallet offer. The Antifraud approval checks the
active employment, enrolled holder key, reviewed version and verified
source-issuer proof. A veterinary employee's training belongs to the person's
training and education collection. Clinical records remain with their health
provider.

Prove the authorized issuer decision and authoritative readback. Then redeem
the offer from the enrolled personal wallet using OpenID for Verifiable
Credential Issuance (OpenID4VCI), and show the same reviewed version in
Antifraud Personal. Verify denial for unrelated staff, a different holder and
a different wallet key. Repeat after issuer revocation. The existing local
Fabric gate establishes eligibility for an offer and revocation. The full
handoff still requires a combined run with the issuing application and the
personal wallet.

The legal employer can later attest to the start, active status or end of an
employment period using its own authorized issuance path. The existing
training approval requires active employment. Historical employment needs its
own policy so an authorized former employer can confirm past dates without
reactivating staff or clinical permissions. A related employment agreement
can remain under its existing document permissions. See the
[Gateway acceptance and SP-17 scope](https://github.com/antifraudservices/antifraud-gw-node-ts/blob/main/docs/DOCUMENT_PRODUCT_ACCEPTANCE.md#employment-history-as-a-separate-credential).
