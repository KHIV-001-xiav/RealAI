# XiAV subscription payments — Flutterwave setup

Status: integration code is prepared; live collections remain disabled until XiAV's own Flutterwave merchant account is approved and its two server-only secrets are configured.

## Payment ownership

This integration collects XiAV workspace subscription fees into XiAV's own merchant account. It must never reuse a workspace's `payment_connections`, Pesapal credentials, or Flutterwave credentials. Merchant payments configured by a XiAV customer remain separate and settle to that customer's own provider account.

## What is implemented

- An owner/admin can pay an issued or overdue subscription invoice from **Dashboard → Plans**.
- Checkout is hosted by Flutterwave. The current UGX checkout methods are card and Uganda mobile money, subject to the methods enabled on XiAV's approved merchant account.
- Every checkout attempt has a unique XiAV transaction reference and is tied to one immutable invoice amount and currency.
- The callback and webhook both retrieve the transaction from Flutterwave's API. The browser redirect and webhook payload are not treated as proof of payment.
- Activation occurs only in a service-role-only database function after the provider confirms successful status, exact transaction reference, exact invoice amount, and UGX currency.
- Repeated webhook delivery is idempotent. A mismatched payment is held for manual review and does not activate a plan.
- Monthly and annual plans are prepaid. There is no recurring debit or automatic renewal.

## Required Vercel environment variables

Add these as **Sensitive/Encrypted** variables in the existing Vercel project `realai`, with the production target only after live merchant verification:

| Variable | Value |
| --- | --- |
| `XIAV_FLUTTERWAVE_SECRET_KEY` | XiAV's live Flutterwave Secret Key. Server-side only; never a public key. |
| `XIAV_FLUTTERWAVE_WEBHOOK_HASH` | The exact secret hash configured for XiAV's Flutterwave live webhook. |

Do not put either value in source control, a client-side variable, a public issue, or a ChatGPT message. Generate/download the secret key inside the Flutterwave dashboard and paste it directly into Vercel's encrypted environment-variable editor.

For a safe non-production test, use Flutterwave test credentials and a separate non-production deployment/database. Never put a test key in Production or a live key in a test deployment.

## Configure the Flutterwave live dashboard

1. Create or sign in to XiAV's own Flutterwave merchant account and complete its Uganda verification. Flutterwave's Uganda guidance lists different documents for individual, sole-proprietorship and limited-entity accounts; provide accurate identity, bank-settlement and business details.
2. In **Settings → Developers → API Keys**, generate the live Secret Key. Flutterwave says the generated secret is shown for immediate download, so save it directly into Vercel as `XIAV_FLUTTERWAVE_SECRET_KEY`.
3. In **Settings → Webhooks**, set the URL to:

   `https://xiav.business/api/subscriptions/flutterwave/webhook`

4. Create a strong random webhook secret hash in the Flutterwave dashboard and save the exact same value in Vercel as `XIAV_FLUTTERWAVE_WEBHOOK_HASH`. Do not hash it again before saving.
5. Enable payment/charge notifications and save the webhook configuration.
6. Confirm that UGX card and Uganda mobile-money collections are enabled on the approved merchant account. The hosted checkout requests those options but does not override provider account restrictions.
7. Redeploy the Vercel Production deployment after saving both environment variables.

Flutterwave dashboard setup and merchant verification are external account steps; XiAV cannot complete them without the account holder's own KYC and authenticated access.

## Go-live verification checklist

- [ ] XiAV merchant account is approved for live Uganda collections.
- [ ] Live secret key and webhook hash are saved as Sensitive variables on Vercel Production.
- [ ] Production webhook URL is saved in Flutterwave and a test notification is received.
- [ ] A low-value live UGX payment is completed by a consenting tester.
- [ ] XiAV's invoice is marked paid only after server-side verification, and the correct workspace plan is active.
- [ ] A cancelled/failed payment leaves the invoice unpaid and the workspace on its existing plan.
- [ ] A duplicate webhook does not extend the paid period twice.
- [ ] Settlement is visible in XiAV's Flutterwave dashboard/bank or mobile-money settlement account.

Do not advertise instant online subscription payments until the live checklist passes.

## Current published Uganda pricing reference

Flutterwave's current Uganda pricing page lists 3% for local wallets/mobile money and 4.8% for local card transactions, excluding VAT and other applicable local taxes. Check the live merchant dashboard and agreement for the fees that actually apply to XiAV before publishing tax-inclusive prices.
