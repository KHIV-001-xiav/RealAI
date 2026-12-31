# XiAV Payments Milestone

**Status:** Pesapal and Flutterwave hosted-checkout adapters are implemented; merchant onboarding, gateway-specific sandbox tests and live activation remain gated. No customer payment has been collected by XiAV yet.  
**Initial market:** Uganda, designed for country/currency-specific expansion across East Africa.  
**Primary model:** each business is the merchant of record and receives settlement into its own payment-provider merchant account.  
**Gateway model:** seller-owned Pesapal or Flutterwave connections; customer methods depend on merchant approval, currency and provider availability.

## 1. The customer experience

XiAV must not ask a customer to pay an unconfirmed estimate. The current storefront correctly treats a basket as an order request: the customer submits their details, the business reviews availability and terms, and acceptance creates a draft order. The payment milestone extends this flow rather than bypassing it.

1. A customer selects products and submits an order request from the business's public XiAV storefront.
2. The business reviews the request, confirms quantities, product availability, delivery or collection terms, and the final payable amount.
3. The business confirms the order using the existing order lifecycle. The business can then create a payment request for that confirmed order.
4. XiAV creates a random, unguessable, expiring payment URL. The business shares it with the customer using its existing contact channel. The first release does not assume an SMS or WhatsApp messaging integration.
5. The customer opens the mobile-friendly payment page, reviews the business name, order reference, amount and currency. The business chooses an active gateway when preparing the request; the hosted provider page shows the methods available to that merchant and currency.
6. The customer is redirected to the provider's hosted checkout. XiAV never collects or stores card numbers, CVV or wallet PINs.
7. Pesapal IPN or Flutterwave webhook/callback events are treated only as signals. XiAV asks the relevant provider's server API for the authoritative transaction status.
8. XiAV marks an order paid only after server-side verification confirms a successful status and matching merchant reference, transaction ID, amount and currency.
9. XiAV records the verified transaction, adds an audit event and makes a receipt available to the customer and business.

A return to XiAV's success page is not proof of payment. A customer closing the browser, a delayed notification or a provider redirect must never mark an order paid.

## 2. Customer payment choices

The initial Uganda checkout should expose only methods actually enabled for the connected merchant account:

- **Uganda (UGX):** MTN MoMo and Airtel Money through an enabled Pesapal or Flutterwave merchant account; Visa/Mastercard through the merchant's enabled card route.
- **Kenya (KES):** M-Pesa through Flutterwave's Kenya payment option, and cards where enabled. Do not show M-Pesa for UGX checkout.
- **Tanzania/Rwanda:** country-specific mobile-money methods only when the provider and merchant account enable them for TZS/RWF.
- **Lyca-issued Mastercard and other bank cards:** use the ordinary card option; issuer permissions, online/international settings and any 3-D Secure challenge still apply.
- **Cash on delivery or collection**, only when the business enables it. This is a manual collection workflow and must not be shown as an online payment confirmation.

The gateway and merchant account determine which electronic methods are available. XiAV must not promise every method for every merchant, customer or transaction. The UI should hide unavailable methods and show the supported currency before payment begins.

Pesapal remains an important Uganda option for MTN/Airtel Mobile Money and cards. Flutterwave is added as a second hosted-checkout connector, with a country/currency payment-method map (UGX local mobile money and cards; KES M-Pesa and cards). These are provider capabilities, not proof that a particular XiAV merchant is approved or every method is active. Confirm onboarding eligibility, KYC, settlement timing, supported currencies, fees, refund handling and support with each provider and pilot business before production.

## 3. Merchant ownership and settlement

- Each business connects its own verified payment-provider merchant account.
- Each business's Pesapal credentials/IPN registration or Flutterwave secret key/webhook hash belongs to that business and must be scoped to its XiAV workspace and environment.
- The customer pays the business merchant account. XiAV does not receive pooled funds, hold funds, split payouts, run escrow or promise seller settlement.
- XiAV must not collect a business's consumer key or secret through an ordinary storefront form or send it to a browser/mobile client.
- Only authorised workspace owners/admins can add, rotate, test or disconnect payment credentials. Managers and staff may see safe connection status and payment outcomes only when the workspace role permits it.
- A workspace can disable online payments without disabling order requests or manual cash collection.

This model keeps the early product focused on checkout and payment records. A marketplace settlement/split-payment model would create materially different merchant vetting, dispute, chargeback, refund and regulatory responsibilities and is not part of this milestone.

## 4. Application and data boundaries

Use a provider-neutral checkout entry point at the order/payment layer. Provider-specific API shapes remain inside their server adapters: Pesapal API v3 or Flutterwave V3 hosted checkout, callbacks and transaction verification. The current implementation keeps one active checkout attempt per order at a time, regardless of gateway; a new attempt can only be created after the prior attempt reaches a terminal state or an unused link expires.

Proposed persistence concepts:

### Merchant payment connections

One record per workspace/provider/environment, containing provider name, country, supported currency, connection status, provider merchant identifier, IPN registration identifier, safe display metadata and encrypted credential material. Enforce uniqueness for the workspace/provider/environment combination. Keep raw secrets encrypted with authenticated encryption (AES-256-GCM or an approved managed KMS equivalent) using a key available only to server runtime. Rotation must not break transactions that are still awaiting final provider status.

### Payment attempts / ledger

A separate row for every attempt, containing workspace and order foreign keys, provider, environment, internal payment ID, unique merchant reference, provider tracking ID, amount, currency, method where confirmed by provider, normalized status, creation/expiry/verification timestamps and a minimal provider response record. Use exact decimal or integer minor-unit amounts; never floating-point math for money. Uniquely constrain provider tracking IDs and merchant references within their appropriate provider/environment scope.

Retain attempts as an append-only financial history. A retry creates a new attempt with a new unique reference; it does not overwrite a previous failed or pending transaction.

### Public payment links

Use a cryptographically random bearer token with at least 256 bits of entropy. Store only a secure hash of the token, bind it to one order and one payment attempt, set a short configurable expiry, and support revocation. Do not use sequential order IDs or customer phone numbers as checkout tokens. Public lookup must disclose only the minimum order/business data needed to pay.

### Order state

Keep order fulfilment state separate from payment state. A verified payment does not silently mark an order delivered or fulfilled. A business's confirmation and stock controls remain authoritative. The existing order lifecycle and cancellation/restock rules must be reconciled with the payment ledger before implementation.

Suggested normalized attempt states: `created`, `pending`, `completed`, `failed`, `reversed`, `expired`, `under_review`. Map provider states explicitly; unknown states remain pending/under review rather than being interpreted as success.

## 5. Pesapal API v3 integration rules

Use Pesapal's server-to-server API v3:

1. Authenticate using the connected merchant's consumer key and consumer secret. Tokens are short-lived; request or refresh them server-side as required.
2. Register the XiAV notification URL and persist the returned IPN identifier for that merchant connection.
3. Submit one hosted checkout request with a unique merchant reference, exact amount, ISO currency, description, callback URL, registered notification identifier and valid billing/contact details.
4. Redirect the customer to the provider-returned hosted checkout URL. Never construct a payment URL from untrusted client parameters.
5. On IPN/callback, validate the payload shape and locate the matching pending attempt using provider tracking ID and merchant reference. Treat the incoming event as a signal to check status, not a payment receipt.
6. Query Pesapal's Get Transaction Status endpoint from the server. Require the provider's completed status and verify transaction amount, currency, merchant reference and internal order/payment reference before changing any order state.
7. Make processing idempotent with database uniqueness and row locking. Duplicate IPNs, retries, browser refreshes and repeated status checks must not create duplicate ledger entries or double-mark money as received.
8. Record a minimal, redacted event trail for troubleshooting. Never log bearer tokens, consumer secrets, cardholder data, CVV, wallet PIN or full billing details.

Pesapal documentation:
- [API v3 overview](https://developer.pesapal.com/how-to-integrate/e-commerce/api-30-json)
- [Register IPN](https://developer.pesapal.com/how-to-integrate/e-commerce/api-30-json/registeripn)
- [Submit order request](https://developer.pesapal.com/how-to-integrate/e-commerce/api-30-json/submitorderrequest)
- [Get transaction status](https://developer.pesapal.com/how-to-integrate/e-commerce/api-30-json/gettransactionstatus)
- [Pesapal Uganda](https://www.pesapal.com/)

Verify the current endpoint paths, request fields, API versions and provider requirements against the documentation when coding. Do not copy sandbox credentials into production configuration.


## 6. Flutterwave V3 integration rules

- Use the merchant's server-only secret key; encrypt it with the same authenticated-encryption envelope used for other provider credentials.
- Save a hash of the merchant-configured webhook Secret Hash. The public webhook route validates the incoming `verif-hash` header against the stored workspace/environment hash.
- Submit a hosted checkout using the XiAV merchant reference, fixed order amount/currency, buyer contact details, and an HTTPS callback URL.
- Select checkout methods by order currency: UGX uses the Uganda mobile-money option plus cards; KES uses M-Pesa plus cards; TZS/RWF use their documented local mobile-money options plus cards; other currencies default to cards unless provider coverage is validated.
- Treat browser redirects and webhook payloads as signals only. Query Flutterwave's transaction verification endpoint server-side and check transaction ID, tx_ref, status, amount and currency before an order is marked paid.
- Keep provider secret keys and webhook Secret Hashes out of client bundles, URLs, logs and mobile app configuration.

Flutterwave references:
- [V3 Standard hosted checkout](https://developer.flutterwave.com/docs/collecting-payments/standard)
- [Verify a transaction](https://developer.flutterwave.com/docs/transaction-verification)
- [Webhooks](https://developer.flutterwave.com/docs/webhooks)
- [Supported payment methods and currencies](https://developer.flutterwave.com/docs/payment-methods)

## 7. Security, tenant isolation and operational safeguards

- Keep all payment provider requests on the server. No provider secret or encryption key may use a `NEXT_PUBLIC_` environment variable or be bundled into the mobile application.
- Encrypt merchant credentials at rest using an authenticated-encryption scheme with a key held outside the database. Fail closed if encryption configuration is absent or invalid.
- Apply Row Level Security to all payment tables. Every read/write must be scoped to the authenticated user's verified workspace membership; public payment access must use a narrowly scoped, expiring bearer token rather than general table access.
- Use least privilege. Only workspace owners/admins can manage connections. Public users can read one payment summary through its valid token, not list orders, payment attempts, merchant settings or credentials.
- Use server-side rate limits for payment-link creation, checkout initiation and public token lookups.
- Check amount and currency against the order snapshot at initiation and again against the provider's completed transaction. Never accept an amount, currency, merchant reference or destination account from the browser as authoritative.
- Keep order payment status in sync from the verified ledger only. A normal authenticated dashboard edit must not be able to convert an unverified provider attempt into a verified payment.
- Use idempotency keys and database uniqueness for checkout creation and notification processing.
- Do not automatically refund, release stock, fulfil, pay suppliers or send payouts based only on a model/AI suggestion. Any consequential action remains subject to explicit business permissions and existing approval rules.
- Define support procedures for delayed, duplicate, reversed, disputed and incorrectly attributed payments before the pilot.
- Refunds and partial payments require their own verified provider workflows and ledger model; do not simulate them by manually changing an order's payment status.

## 8. Release stages and acceptance criteria

### A. Sandbox foundation
- A business can save/test its sandbox merchant connection without exposing the secret.
- XiAV can create a hosted checkout using the exact confirmed order total and currency.
- A customer can reach the hosted payment page on a phone.
- Success, pending and failed transactions are normalized consistently.
- No payment status changes merely because a browser visits the callback URL.

### B. Verification and financial correctness
- A completed transaction updates the right order exactly once.
- A duplicate IPN is harmless.
- A fake/invalid IPN cannot mark an order paid.
- Mismatched amount, currency, merchant reference, order or provider tracking ID cannot mark it paid.
- Reversed and unknown provider statuses never look like completed payments.
- Public payment tokens expire, can be revoked and cannot reveal another workspace's order.
- A payment never changes stock or fulfilment state by itself.

### C. Pilot and production
- Run separate buyer and merchant accounts in the Pesapal sandbox.
- Pilot with at least three independent Ugandan businesses, each using its own merchant account.
- Confirm live merchant onboarding, production credentials, merchant fees, settlement timing, supported methods and refund/dispute responsibilities with Pesapal.
- Register and verify production IPN/callback URLs and use production-only credentials.
- Run end-to-end tests on real MTN MoMo, Airtel Money and card flows with low-value agreed transactions, refunds/reversals and settlement reconciliation.
- Launch behind a feature flag; enable only for a business whose connection passes all checks.
- Monitor payment failures, pending duration, webhook retries, mismatches and duplicate events; provide a clear manual support path.

## 9. Explicitly out of scope for the first release

- XiAV acting as merchant of record, pooled collections, split settlement or escrow.
- Automatic transfers to suppliers, riders or other businesses.
- Automatic bank/Mobile Money statement reconciliation.
- Saving card numbers or wallet PINs.
- Partial payments, instalments, subscriptions and automated refunds.
- Automatic order fulfilment after payment.
- Claims that all payment methods are available to all merchants or countries.

## 10. Current implementation boundary

The XiAV storefront accepts an order request; the business can accept it and create a draft order. Direct client updates to an order's payment status are blocked. A business can record an offline payment received or a customer refund paid as an individual amount-based cash-book entry linked to the order. The ledger stores a retry key, payment method and (for mobile money and bank transfers) a required transaction reference. It rejects amounts above the outstanding balance or above the net amount actually received, and the order state is recalculated from cumulative receipts less recorded refunds. Each manual entry is a business attestation: XiAV does not collect, transfer or independently verify the money. A repeated request key does not create a second entry, and a manual mobile-money/bank reference cannot be reused within the same business.

The Pesapal API v3 and Flutterwave V3 hosted-checkout adapters remain server-verified full-order checkout. Verified provider payments create a cash-book receipt linked to both the order and payment attempt. Provider reversals retain the linked receipt as reversed and move the order to review; reversed receipts are excluded from money received. Repeated provider callbacks do not create duplicate receipts. Online checkout for a remaining balance after an offline partial payment, automated provider-initiated refunds, and direct in-marketplace buyer Pay remain follow-up work. The seller can request payment against supplier-side orders created from a Trade Network agreement using the seller's connected gateway.

Payment history is available in the web Orders workspace and native Android Orders screen. Cash-book reporting counts each receipt on its cash-book date and records a refund as money out; it does not count the order total again. The order ledger table remains server-write-only through checked database functions. Provider payment tables remain RLS-protected and inaccessible to browser roles; only server-side payment functions and the service role can access provider credentials and verification data.

Keep the Vercel payment encryption key and Supabase server credential server-only; do not put either in a `NEXT_PUBLIC_*` variable or Git. A business owner/admin connects a seller's Pesapal or Flutterwave sandbox account from `/dashboard/payments`, configures the provider notification URL and runs provider sandbox transactions. A sandbox transaction is not a settlement to a real business. Production activation still requires each business's approved merchant account, live credentials, webhook/IPN registration and end-to-end live verification.
