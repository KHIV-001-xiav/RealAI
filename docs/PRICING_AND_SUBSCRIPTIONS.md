# XiAV pricing and subscription operating rules

Status: proposed launch configuration; staged for review, not yet a public billing launch.

## 1. Pricing

All launch prices are denominated in Uganda shillings (UGX). Each subscription applies to one business workspace (one `organizations` record), not to an individual user account.

| Plan | Monthly | Annual prepaid | Annual saving |
|---|---:|---:|---:|
| Free | UGX 0 | UGX 0 | — |
| Start | UGX 20,000 | UGX 200,000 | UGX 40,000 |
| Pro | UGX 59,000 | UGX 590,000 | UGX 118,000 |
| Business | UGX 149,000 | UGX 1,490,000 | UGX 298,000 |
| Enterprise | Custom quote | Custom quote | Agreed in proposal |

Annual prices equal ten monthly payments, representing two months' equivalent saving. No automatic recurring debit is enabled. The invoice must show any applicable taxes and the payment instructions before the customer pays; do not imply that taxes are included or excluded until the company's tax treatment has been confirmed.

## 2. Launch entitlements

| Limit per workspace | Free | Start | Pro | Business |
|---|---:|---:|---:|---:|
| Team members | 1 | 2 | 5 | 20 |
| Active products | 80 | 500 | 2,500 | 20,000 |
| Active customers | 150 | 500 | 5,000 | 50,000 |
| Orders created per month | 500 | 1,500 | 5,000 | 20,000 |
| Cash-book entries created per month | 1,000 | 3,000 | 10,000 | 50,000 |
| XiAV AI requests per day | 20 | 35 | 100 | 300 |
| AI marketing drafts per day | 3 | 8 | 25 | 80 |

Daily AI periods reset at midnight Africa/Kampala. Monthly order and cash-book counts use the calendar month in Africa/Kampala. Counts are per workspace. The enterprise tier uses limits agreed in its signed proposal.

The limits are initial rollout caps, not claims that one tier is suitable for every business. Review AI-provider cost, customer activity and support burden monthly before changing them. No customer should be given an unannounced lower limit.

### Current product scope

- A subscription covers one XiAV business workspace. Multi-location management is not part of these launch entitlements.
- Product, customer, team-member, monthly order and cash-book caps are enforced by database triggers. Existing records are not deleted when a workspace reaches a cap; new writes that exceed it are rejected.
- The Agent API checks the daily AI allowance before calling the AI provider. The Marketing Agent uses its own server endpoint, which consumes both the AI allowance and the separate marketing-draft allowance atomically. The server determines the meter from the endpoint path, not from a client-supplied quota flag.
- Video generation is not included in the subscription allowance. It remains a separate, explicitly confirmed, pay-as-you-go action because the video provider charges by generated duration/job.
- Advanced-insights tier gating, priority support, custom integrations and multi-location capability are not launch entitlements. Do not sell them as plan benefits until they have been shipped, tested and included in the plan catalogue.
- Enterprise limits and service commitments must be written into the individual proposal. Do not promise integrations, priority support or multi-location capability unless separately built and expressly agreed.

## 3. Workspace subscription state

`organization_subscriptions` stores one row per workspace. Existing workspaces are backfilled to Free. New workspaces receive Free automatically.

Paid access is effective only when:
- `status = active` and the paid period has not ended; or
- `status = trialing` and the 30-day trial has not expired; or
- `status = past_due` and an explicitly set grace period has not expired.

After the paid entitlement or trial expires, the effective plan falls back to Free. Records remain in the workspace. The product does not delete sales, stock, customers or history to enforce a plan limit.

A 30-day Pro trial is available once per workspace, without a payment card. The founder must approve and activate the trial from the Founder Console. The database rejects a second trial activation for that workspace.

Cancellation is not an automatic renewal operation. The current launch has no customer self-serve cancellation control; cancellation or period-end changes must be handled by XiAV support and recorded on the subscription row. Do not describe cancellation as instant or self-serve until the UI is implemented.

## 4. Subscription request and invoice flow

1. A workspace owner or admin selects a paid plan and monthly or annual billing, or requests the one-time Pro trial.
2. XiAV stores a pending request. A request does not change the plan and does not charge the customer.
3. A founder reviews the request and issues an invoice. Standard plan amounts come from `xiav_plan_catalog`; Enterprise amounts are entered from an approved custom quote.
4. The invoice is shared with payment instructions through the agreed customer channel. Its default due date is seven days after issue.
5. The founder checks the actual bank, mobile-money or provider settlement record. The Founder Console requires the payment method, reference and an explicit manual confirmation.
6. The server-side activation function verifies that the acting account is a XiAV platform administrator, marks the invoice paid and activates the subscription period atomically.

The current flow is **manual verification**. It is not a live Pesapal, Flutterwave, MTN MoMo or Airtel Money subscription checkout. Merchant payment connections configured by an individual business are for that business's own customers and must never be reused for XiAV SaaS fees.

The invoice table includes provider/reference fields so a later integration can reconcile provider callbacks. A future automated provider integration must verify webhook signatures, amount, currency, invoice identity, idempotency and settlement status before activating access.

## 5. Payment, expiry and data rules

- Monthly and annual subscriptions are prepaid for their stated period.
- No automatic renewal, silent charge or saved-payment-method debit is active.
- An invoice is not a receipt. Only a verified payment changes a paid subscription to active.
- The founder must not mark payment received based only on a screenshot or customer assertion if settlement cannot be independently confirmed.
- A paid period is calculated from the date the verified payment is activated. The end date is inclusive.
- The database supports a `past_due` grace window, but no automatic dunning scheduler is enabled. Any grace period must be deliberately recorded by the platform operator.
- On expiry, the effective entitlement falls back to Free. Data is retained. The interface should explain that some new writes may be blocked until the customer upgrades or stays within Free limits.

## 6. Security boundaries

- Billing is workspace-level. Only workspace owners and admins may read subscription details, invoices and upgrade requests or submit a plan request.
- Team members cannot edit their plan or alter invoice status.
- Client roles cannot write subscription rows or invoice rows. Founder activation runs through service-role-only functions, and the database function independently checks the supplied founder ID against `xiav_platform_admins`.
- Usage records are private. Signed-in users can only consume usage for a workspace where they are a member; the RPC applies the current server-side plan limit and resets the counter by Kampala calendar day.
- Merchant checkout credentials, merchant payment attempts and merchant settlements remain separate from XiAV subscription billing.

## 7. Release sequence

1. Review the plan names, UGX amounts and caps with the founder.
2. Apply the additive subscription migrations to the production Supabase project.
3. Deploy the app containing the plan page, request action, usage gate and founder invoice console.
4. Verify Free backfill, one paid plan request, one invoice, manual verification and a one-time Pro trial in a controlled test workspace.
5. Configure the real XiAV-owned subscription collection account before advertising instant online payment. Until then, communicate the manual invoice process clearly.
6. Monitor daily AI use, failed AI calls, support load, customer conversion and plan limit rejections before revising caps.

Production database and deployment are intentionally not changed by this branch. The migrations have been applied only to the development Supabase project for validation.
