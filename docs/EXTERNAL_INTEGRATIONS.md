# External integration status and sandbox access

Provider documentation reviewed **25 December 2026**. The initial pilot is for
Canada and the United States. Start with a synthetic organization and a test
company matching the pilot customer's product edition and country.

The current Professional source has an education issuer inbox and decision
flows. The [use cases](../USE_CASES.md) for indexing invoices, external reads and
accounting imports are planned. Each provider below is a **candidate**. No
authenticated vendor sandbox read, Antifraud Test Network flow or production
integration has been verified for these use cases.

## Local ERPNext evidence on 26 December 2026

A headless connector discovered an exact original shared by a synthetic farm
through the local Gateway. The connector used those bytes to attach the
private PDF to a real ERPNext draft. Repeating the import returned the same
draft. The ERP support role received a denial for the invoice and file. The
same Gateway connection lost both discovery and download after the farm
revoked access. The Gateway used test identities and in-memory grants.
Company, supplier, amount and account were controlled test data. The
Professional portal journey, verified organization and installation
enrollment, business field mapping and Test Network are still open.

The next local proof imported accounting fields from the exact UBL XML
downloaded with the candidate Node SDK. ERPNext read back the assigned
supplier, item and CAD 129.00 total, alongside the private PDF. The source
withdrew both exact grants and the same connection lost both downloads. This
profile uses explicit test master data and supports simple unadjusted
invoices. Signature binding and the real Professional workflow remain open.

In the linked-original pilot, the structured invoice remained at an
authenticated HTTP fixture provider. The connector rejected changed bytes,
verified the restored copy against the supplier's signed manifest and
prepared the ERPNext draft. Withdrawal stopped future downloads without
another call to the provider. Live provider enrollment and the Professional
portal journey remain open.

## Accounting and customer management

| Provider | Test access and enrollment | First test |
| --- | --- | --- |
| QuickBooks Online | Sign in to [Intuit Developer](https://developer.intuit.com/), then use **My Hub → Sandboxes** to select or create the regional company. [Sandbox setup](https://static.developer.intuit.com/output_html/qbo/docs/develop/sandboxes/manage-your-sandboxes.html). | Read a source invoice and [its PDF](https://developer.intuit.com/app/developer/qbo/docs/api/accounting/most-commonly-used/invoice). In the other direction, prepare a proposed supplier bill from a verified GUDI invoice for accounting review before an explicitly approved Sandbox write. |
| Xero | Sign in and activate the [demo company](https://developer.xero.com/documentation/development-accounts/), then register an app in [Xero My Apps](https://developer.xero.com/app/manage). Reauthorize after the demo company resets. | Read a newly shared GUDI invoice and reconcile it to the destination draft and original reference. |
| Sage Business Cloud Accounting | [Create a developer app](https://developer.sage.com/accounting/docs/v1.0.0/guides/quick-start/create-an-app). Sage documents using a trial business instead of a dedicated development sandbox. Its [developer FAQ](https://developer.sage.com/accounting/docs/v1.0.0/guides/learning/key-concepts/faq?tab=a) reports that the developer trial path is unavailable for Canada. Use [Sage Canada](https://www.sage.com/en-ca/sage-business-cloud/accounting/) and [Sage developer support guidance](https://developer.sage.com/accounting/docs/v1.0.0/guides/support/support-expectations?tab=A) to confirm an API-enabled Canadian test business. Confirm the US product and API separately with the pilot customer. | Prove invoice and credit-note readback in the authorized test business. Verify its supported PDF access before promising file retrieval. |
| Sage Intacct | Follow the [Intacct REST quick start](https://developer.sage.com/intacct/docs/1/sage-intacct-rest-api/get-started/quick-start?tab=RegisterType). A customer or partner arranges the Web Services license and a dedicated [non-production company](https://www.intacct.com/ia/docs/en_US/help_action/Administration/Company_environments/company-environments.htm). Register a non-production app. The [Intacct FAQ](https://developer.sage.com/intacct/docs/1/sage-intacct-rest-api/rest-api-faq?tab=RegisterType) links to Sales for organizations without access. | Prove the connection selects the intended company and entity and reconciles the authorized GUDI invoice to one draft bill. |
| HubSpot | Follow [developer test account setup](https://developers.hubspot.com/docs/getting-started/account-types), using **Development → Testing → Test Accounts**. [Company record extensions](https://developers.hubspot.com/docs/apps/developer-platform/add-features/ui-extensions/overview) can render the authorized result. | Open a synthetic company record and show a newly shared invoice from GUDI for the active delegated employee. |
| Zoho Books and Zoho CRM | [Zoho Books sandbox](https://www.zoho.com/books/api/v3/sandbox/) and [connected CRM and Books sandboxes](https://help.zoho.com/portal/en/kb/crm/data-administration/sandbox/articles/finance-integration-support-in-crm-sandbox). Confirm plan access and select the test organizations. | Check that the selected CRM company and test accounting organization resolve to the right GUDI subject. |
| Microsoft Dynamics 365 Business Central | Start with the [Microsoft trial signup](https://learn.microsoft.com/en-gb/dynamics365/business-central/trial-signup), then use the tenant's [sandbox facilities](https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/administration/environment-types). | Read an authorized GUDI invoice into the selected test company and reconcile its source reference. |
| Holded | An additional market option. The [Holded demo-account guide](https://help.holded.com/en/articles/12931323-the-demo-account-testing-environment) describes its test environment and API access. | Evaluate the same delegated read when a future pilot customer uses Holded. |
| ERPNext | Use a self-hosted test instance. Follow [Frappe installation](https://docs.frappe.io/framework-git/getting-started/installation) and [ERPNext integration documentation](https://docs.frappe.io/erpnext/integrating-erpnext-with-other-applications). | Exercise an integration we can operate with synthetic customers and distinct employee roles. |

Sage Business Cloud Accounting, Sage Intacct and Sage 50 are separate products.
Start with the exact product a pilot customer already uses.

### Local ERP configuration

Use a single checkout-root `.env.erp.local` per local test workspace. The
same file holds the test configuration for all configured ERP and accounting
providers. Group settings by provider. Within a provider, identify distinct
installations or country editions through their own setting names. This follows
the single file convention used by the Connect Health EHR test tools.

Git excludes all `.env*` files, including those in subdirectories. The
tracked `env.example` is a public example with placeholders. Distribute an
updated sandbox configuration through an approved shared secret, with access
for the developers who need it. Keep production settings, developer-specific
authorization tokens and other personal credentials outside the shared file.

QuickBooks Online uses the Intuit development client ID and secret and an
explicitly authorized sandbox company. Keep personal OAuth tokens server-side
for the owner of the connection. The local read probe loads `.env.erp.local`
explicitly and calls only the sandbox API. Keep credentials and signed
requests out of issues, logs and documentation.

In the [Intuit OAuth 2.0 Playground](https://developer.intuit.com/app/developer/playground),
select the development app and the Accounting scope
(`com.intuit.quickbooks.accounting`). Connect a Sandbox company and
exchange the authorization code for tokens. The company ID is the Realm
ID shown after consent. Keep that company connection and its refresh
token in private server custody. The developer sign-in identifies the
app owner and company consent authorizes the app's data access.

The Antifraud Professional development app completed Sandbox consent
and token exchange. An authenticated call to the Sandbox
[CompanyInfo endpoint](https://developer.intuit.com/docs/api/accounting/CompanyInfo)
returned HTTP 200 and a QuickBooks company record. In a separate read,
the locally stored refresh token obtained a fresh access token. The
[Sandbox invoice API](https://developer.intuit.com/app/developer/qbo/docs/api/accounting/ecommerce/invoice)
returned an existing invoice and its PDF. In the live local Gateway test,
two reads of the same invoice returned different PDF bytes. The governed
link withheld the changed file. An explicit upload preserved the first
PDF in the encrypted Antifraud invoice index. Authorized readback recovered
it across independent test storage clients. Withdrawing the provider
admission stopped future QuickBooks requests. The uploaded copy remained
subject to the organization's invoice permissions.

This was a local Gateway integration check with the official Intuit
Sandbox. The deployed Professional portal still needs its own authorized
connection test. Mapping a Canadian Sandbox catalog and posting an approved
supplier bill are separate checks. Keep the Canadian company's production
connection separate. [Gateway acceptance](https://github.com/antifraudservices/antifraud-gw-node-ts/blob/5d5a7b2/docs/DOCUMENT_PRODUCT_ACCEPTANCE.md#quickbooks-online-invoice-pdf-source)

An authenticated Sandbox catalog check returned HTTP 200 for preferences,
vendors, payable accounts and items. This company uses USD as its home
currency and has multicurrency disabled. None of the active vendors or
payable accounts is available in CAD. The CAD 2.50 licence bill therefore
needs a Canadian Sandbox company. Choose Canada when creating the Plus
sandbox and authorize Antifraud Professional for that company's Realm ID.
Maintain the CAD amount and approve the exact supplier, items and payable
account in that company before any posting.
[QuickBooks Sandbox setup](https://static.developer.intuit.com/output_html/qbo/docs/develop/sandboxes/manage-your-sandboxes.html)

### Accounting import and commercial roles

An enrolled accounting connector reads the exact signed PDF, UBL and
applicable payment receipt from the buyer's Antifraud index over registered
encrypted Communications. ERPNext then receives the private attachments and
the mapped purchase draft through its own API. For QuickBooks Online the
same Antifraud reads can feed a proposed supplier bill. The QuickBooks
connection uses its own OAuth authorization for one Sandbox company and
explicit mappings for vendor, currency, payable account and items.

QuickBooks uses a `Bill` for a purchase payable and an `Invoice` or
appropriate sales transaction for a sale. Keep the proposed purchase in
Antifraud for review until approval to post it. A recorded vendor payment
is a separate accounting event. For a Sandbox write, reconcile the
destination using a stable request ID and authoritative readback.
QuickBooks documents PDF and XML uploads and links attachments to an
existing transaction. The published attachment allowlist does not include
JSON. Retain the exact JSON receipt in the protected index and use an
authorized reference for it. [Intuit billing guide](https://developer.intuit.com/app/developer/qbo/docs/develop/basic-implementations/basic-billing-implementation) · [Intuit attachments](https://static.developer.intuit.com/output_html/qbo/docs/workflows/attach-images-and-notes.html)

In a proposed reseller model the Canadian distributor is the seller to
the customer. Its checkout, invoice, receipt and support terms identify
the same seller. The distributor books the customer sale and the Stripe
collection in its own accounting company. The supplier's invoice or
licensed distribution agreement governs the separate wholesale payable
or periodic settlement to Fundación UNID or the device partner. The
distribution agreement assigns first-line support, escalation and, for
devices, fulfillment, returns and warranty responsibilities. Confirm
the resale rights and applicable tax treatment in each market before
launching the model. [Stripe seller responsibilities](https://docs.stripe.com/connect/merchant-of-record) · [Canada Revenue Agency](https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/when-register-charge.html)

The planned distribution scope covers Vet, Unified Health Chain (UHC) and
SOS Chain licenses and authorized products and services. The Canadian
company covers Canada and any additional markets explicitly assigned to
it. The Spanish company covers the agreed markets in Europe, the Middle
East and Africa, plus India. List the actual countries, product rights
and support obligations in each agreement. India is in Southern Asia in
the United Nations geographic classification. Commercial coverage does
not determine the customer's verified legal jurisdiction or the identity
channel used by a data space. [United Nations M49 geography](https://unstats.un.org/unsd/methodology/m49/)

If Fundación UNID sells directly, it issues the customer invoice and
the distributor accounts for its agreed commission or support service.
Consider Stripe Connect when the platform needs to route payments among
independent sellers. Choose the seller and responsibilities before
selecting the payment routing. [Stripe Connect charge types](https://docs.stripe.com/connect/charges)

## Veterinary practice management

| Provider | Test access and enrollment | First test |
| --- | --- | --- |
| Provet | Vendors start with the [partnership form](https://developers.provet.com/partnership-form/). Customers building their own integration and approved partners request [API and sandbox access](https://developers.provet.com/api-access-and-sandbox-form/). Confirm that the test tenant has the [side panel and context](https://developers.provet.com/restapi/side_panel.html) enabled on the intended pages. | Open a synthetic client, animal or invoice and read the authorized GUDI material in the panel. Validate identity and permissions on the Antifraud side. |
| ezyVet | Apply through [ezyVet partnerships](https://www.ezyvet.com/become-a-partner). The [commercial onboarding guide](https://developers.ezyvet.com/apply/commercial.html) describes a dedicated sandbox after agreement. An existing customer can request a [private integration](https://www.ezyvet.com/build-a-custom-integration). Agree the interaction surface during scoping. | Verify the selected client or animal and read the permitted GUDI record through the agreed surface. The [existing Xero integration](https://www.ezyvet.com/integrations/xero) is a separate accounting workflow. |

An application's vendor credentials identify the integration to its provider.
A role or context from the provider still needs an independent Antifraud
disclosure grant and trusted employee binding. The same applies to a downloading
accountant and a veterinary employee.

## Evidence to record per provider

- Product, country, external test environment, deployment revision and test date.
- Selected source index, synthetic document reference and test identities or
  role labels, without recording credentials or tokens.
- Observed metadata, exact file version or digest, and authoritative readback.
- Expected denials and a fresh fetch after revocation or role removal using the
  existing connection.
- Results for provider sandbox, local acceptance and Test Network as separate
  observations. An available sandbox or a mock response is discovery evidence.

The [shared document and invoice acceptance register](https://github.com/antifraudservices/antifraud-gw-node-ts/blob/main/docs/DOCUMENT_PRODUCT_ACCEPTANCE.md)
tracks the parallel product journeys, offline Expo acceptance and the OWASP
security requirements.

## Reuse with Connect Health and SOS Gateway

Use the same neutral Connect Health Personal and Professional flows through
their owning shared components and SDKs wherever the actor, grant, lifecycle
and operation have the same meaning. The common flow covers account connection,
exact recipient and scope selection, authoritative readback, audit and
withdrawal. Professional also reuses trusted client, organization and active
employee role resolution. White-label configuration selects the presentation
and domain vocabulary. Reuse an existing shared implementation instead of
copying the portal's local code. A capability that currently lives in only one
portal needs an ownership review before it is extracted for both consumers.

Antifraud and SOS Gateway should share equivalent neutral authorization,
tenant routing, protected storage, document integrity, auditable receipts and
revocation behavior through the owning libraries where the boundaries match.
Antifraud keeps its commercial document model and sector-specific policy.
The clinical FHIR representation belongs at the health exchange boundary.

For healthcare billing, a compatible electronic health record may send a FHIR
`Invoice` or make it available for authorized retrieval. Where the source
provides a PDF or structured invoice file, a FHIR `DocumentReference` can carry
or reference it. Use the source profile's identifiers or bundle to correlate
the resources. A compatible exchange can carry an Antifraud signed document
manifest as supporting material using the same referencing mechanism. FHIR R4
`Invoice` has no standard attachment field. Preserve the original document
and proof when provided, with its source and version.
The health adapter can expose a permitted Antifraud billing record without
copying the clinical chart into the business index. The subsequent disclosure
grant controls which billing fields and exact file versions a recipient sees.

Use the applicable payer profile for `Claim` and `ExplanationOfBenefit`.
Where the exchange provides it, a `PaymentNotice` describes payment status and
`PaymentReconciliation` allocates payer payments to invoices or claims. Preserve
each as a distinct source record. A billing integration must prove the actual
EHR resource, scope and attachment behavior. This billing exchange is planned;
a passing clinical summary integration does not prove billing access.

[HL7 FHIR Invoice](https://hl7.org/fhir/R4/invoice.html) ·
[HL7 FHIR DocumentReference](https://hl7.org/fhir/R4/documentreference.html) ·
[HL7 FHIR Claim](https://hl7.org/fhir/R4/claim.html) ·
[HL7 FHIR ExplanationOfBenefit](https://hl7.org/fhir/R4/explanationofbenefit.html) ·
[HL7 FHIR PaymentNotice](https://hl7.org/fhir/R4/paymentnotice.html) ·
[HL7 FHIR PaymentReconciliation](https://hl7.org/fhir/R4/paymentreconciliation.html)

## Invoice originals from Professional

Open Documents, choose a PDF or XML invoice and select Add invoice. The
portal sends the bytes to its own protected intake route. The route
uses the existing document contract and the published Node SDK, with a
short-lived Gateway access token resolved from the individual portal
session and the active workforce assignment. It reports the original reference only
after reading the exact bytes back through the same Gateway authority.
That confirms file integrity and does not imply issuer verification.
The same workspace lists authorized saved invoices and can download the
original through the private invoice index, including after a page reload.

For a licence purchase, open **View saved invoices** and select **Check
issuer proof** on the invoice. **Download payment receipt** appears when
the Gateway associates an original receipt with the exact signed PDF and
UBL pair and the current buyer can read it. The link selects that proof
version. Its authenticated download verifies the original receipt and
checks the buyer session again before returning the bytes. The receipt is
a distinct JSON attachment.

This action requires the Gateway receipt association and the Node SDK
method `readVerifiedIndexedInvoiceCheckoutReceipt`. When the installed
SDK lacks that method, the portal continues to show the independently
verified invoice. Verify the receipt in the same browser session as the
invoice after deploying the exact SDK and Gateway releases.

The deployment configures `ANTIFRAUD_DOCUMENT_PORTAL_ORIGIN`,
`ANTIFRAUD_DOCUMENT_GATEWAY_ORIGIN` and
`ANTIFRAUD_DOCUMENT_SESSION_MODULE`. The module is a server-owned
absolute CommonJS path exporting `resolveDocumentSession(cookie)`.
For Firebase login, the same module exports `exchangeDocumentPortalSession(request)`.
The browser sends its freshly acquired Firebase ID token to the portal's
`POST /api/documents/session` with an Authorization bearer header. The
server verifies the login and current document assignment before issuing
a secure cookie scoped to that portal host. Gateway document requests
continue through the registered encrypted Communication SDK.
The module also exports `endDocumentPortalSession(request)` for same-origin
`POST /api/documents/session/end`. It revokes the exact browser session in
the protected registry before returning the expired cookie. The portal resets
its document panels after confirmation. It requires that confirmation before
exchanging another account's login for a new document session.
It verifies the opaque browser session and returns a Gateway access
token with the necessary register and own-read scope, or no session.
The deployed invoice route also requires `resolveInvoiceCommunication`.
The resolver must open the current session's enrolled custody and supply
sealed request and verified response operations through the shared SDK.
A deployment that supplies session resolution alone returns service unavailable.
This is a server-enforced authorization and transport control. The route
contract tests exercise server rejection of a session-only module. The
Chromium and Gateway HTTPS integration verifies registered encrypted POSTs,
including exact originals and rejection after the portal session is withdrawn.
These tests provide local evidence for the invoice boundary of
[OWASP ASVS 5.0 requirement 8.3.1](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x17-V8-Authorization.md).
The browser chooses neither the account nor an upstream destination.
Use HTTPS for the portal and Gateway in deployed environments. An
explicit loopback test flag is permitted in development.

The upload is bounded to 700 KiB to fit the Gateway's inline attachment
request profile. The workspace also lists the eligible provider connections from the
current server session. An authorized user selects a provider and enters
its invoice reference. The Gateway captures and indexes the exact
version and verifies it again on download. The session adapter may
return `documentProviders` entries containing a `reference` and
`label`. A browser choice does not grant provider access.

Additional approved classifications, verified issuer proof presentation
and production account enrollment remain separate acceptance steps.

From a saved invoice, Manage access lists the applicable accounting
connections from the current portal session and grants limited access to
that exact original. The owner can reopen the invoice to see and withdraw
its existing grants. The portal session adapter can expose
`documentRecipients` entries containing a trusted `reference` and
`label`. The Gateway checks the current installation and staff binding
before it allows a download. The portal chooses the permission duration
from 1 hour, 1 day or 7 days.


### Sign as the supplier

In Documents, go to **Sign a supplier invoice**. Enter the approved invoice
reference and choose **Create signing request**. Use **Find my invoice
signing requests** to reopen an addressed request after leaving the portal.
An exact signing request reference can also open the review. Compare the
invoice PDF, invoice XML and supporting records.
Confirm the displayed version, then choose **Sign as supplier**. The portal
shows a registration receipt for that version after the Gateway has read
back the issuer proof for both invoice representations. The recipient's
delivery or service acceptance is a separate approval.

The Next.js route delegates to the shared Node SDK and requires a trusted
document session. The session supplies a Gateway token scoped to invoice
issuance and can expose a server-side `signReviewedInvoice` callback. The
same server-side module supplies `decodeInvoiceManifest` using the shared
canonical codec. The wallet adapter owns user confirmation, key custody,
session expiry and exact proof replay on a retry. The browser sends the
request reference and review binding. A changed key or version requires a
fresh review. The Gateway controls which assignment can open the request.

| Shared control | Consumer | Adapter | Interaction and browser evidence |
| --- | --- | --- | --- |
| `InvoiceIssuancePanel` | Professional commercial Documents | `createInvoiceIssuanceClient` and `serveConfiguredInvoiceIssuance` from the Node SDK | Shared component and BFF tests verify version binding and explicit approval. Chrome downloads the originals and registers the proof for buyers in both portals. |
| Shared reviewed document approval controls | Supplier invoice in Professional and recipient confirmation in Personal and Professional | Invoice issuance and fulfillment approval adapters | Component tests cover the two confirmation actions. The local browser journey exercises both wallet calls separately, with ERPNext draft readback. |

Production needs a provider for addressed signing requests and a current
organization and signer enrollment. The local fixture provides a distinct
session and ML-DSA-65 wallet for the supplier. It does not represent a live
issuer or wallet provisioning service.

### Check an invoice issuer

Open Documents, choose View saved invoices and select Check issuer proof
on the saved PDF or XML. The portal asks the Gateway to check the issuer
signature and the exact originals in the signed invoice manifest. It shows
the issuer and the count of verified originals, including fulfillment
records. A delivery receipt can carry a separate signature from the
recipient. The local browser run used synthetic issuer enrollment and an
authenticated provider. A deployment needs a configured document source
with evidence and issuer trust before it can verify actual suppliers.


### Proof required by an accounting connector

An active invoice grant also allows the enrolled accounting connection to
request the proof status of that exact original. The local ERPNext pilot
checks the separately shared PDF and XML and requires both to verify
against the same issuer manifest before creating a draft. Withdrawal
blocks subsequent file reads and proof checks for that grant. The
portal's issuer check is also available to the index owner.


### Prepare an offline copy

Check the issuer proof in the private invoice index and choose Download
offline package when the Gateway offers it. Open the downloaded file in
the matching Antifraud Expo app. The app needs its approved issuer status
authority configured before going offline. The package contains the exact
invoice originals and should be stored as confidential invoice material.


### Review and approve an agreement

Open Documents and choose Find my agreements. The list shows the
agreements addressed to your active assignment and their signing status.
Open a ready agreement or enter an exact version received from the
approval workflow. Review the original and confirm **I reviewed this
version and approve signing it**. **Approve with wallet** sends the
reviewed intent to the wallet enrolled for this session. For ordered
signing, the next party's review becomes available after the preceding
proof has been recorded. The portal shows the number of signatures
recorded on that version.

The trusted document session can provide a server-side
`signReviewedAgreement` callback. It owns the wallet confirmation and
returns only a detached proof for the supplied payload and key. A
configured document session alone does not enable signing. Real wallet
connection and assignment provisioning require deployment evidence.


### Download an education booklet

Open Documents, choose Find my credentials and select the records you
want to include. Download selected credentials creates one private
package containing the exact originals and proof material for the
selected records. The session must be linked to the holder and have the
current education booklet permission. Withdrawal after listing prevents
a new download. Keep the package with the same care as the original
education records.
