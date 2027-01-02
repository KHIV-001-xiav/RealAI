# XiAV pricing and subscription operating rules

Status: production subscription foundation deployed on 2 January 2027. XiAV plans, workspace entitlements, owner/admin plan requests and founder-issued invoices are live. A separate XiAV-owned Flutterwave hosted checkout, callback/webhook verification and payment activation flow is implemented in PR #96; it remains disabled until XiAV completes provider onboarding and configures its own live credentials. Recurring debit and automatic renewal are not enabled.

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

The automated checkout implementation uses XiAV's own Flutterwave merchant account, not a business workspace's merchant connection. It offers a hosted UGX checkout, receives callbacks/webhooks, then independently retrieves the transaction from Flutterwave and checks the transaction reference, successful status, exact invoice amount and currency. A private payment-attempt ledger and service-role-only database function activate the subscription atomically and safely handle duplicate webhook delivery. A payment redirect, customer screenshot or client-submitted reference never activates access.

The checkout is fail-closed and remains unavailable until XiAV's Flutterwave merchant account is approved and the two server-only production variables `XIAV_FLUTTERWAVE_SECRET_KEY` and `XIAV_FLUTTERWAVE_WEBHOOK_HASH` are configured, with the webhook registered at `https://xiav.business/api/subscriptions/flutterwave/webhook`. See [XiAV Subscription Payments Setup](./XIAV_SUBSCRIPTION_PAYMENTS_SETUP.md). Manual founder settlement verification remains available as the fallback for invoices. Merchant payment connections configured by an individual business are for that business's own customers and must never be reused for XiAV SaaS fees.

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

## 7. Release status and remaining launch work

Completed on 2 January 2027:
- Reviewed the five UGX plan definitions and workspace caps.
- Applied all ten reviewed subscription migrations to the production Supabase project.
- Backfilled all nine existing production workspaces to Free.
- Deployed the web application, including the business plan page and founder subscription console, to the production Vercel project.
- Verified the production plan catalogue, workspace backfill, RLS on all five subscription tables, and founder-only activation permissions.
- Ran rollback-only production smoke tests for AI/marketing usage metering, Pro trial activation, and the full paid-plan request → invoice → verified-payment → plan activation lifecycle. Smoke-test records were rolled back; no real workspace was upgraded.

Remaining before advertising online subscription payments:
1. Exercise the request and invoice journey with a real consenting pilot business, without marking a payment received until actual settlement is independently confirmed.
2. Confirm XiAV's legal entity, invoice wording, tax treatment, payment instructions, customer-support contact and refund/cancellation policy.
3. Complete XiAV's own Flutterwave Uganda merchant onboarding, set the two Sensitive Production environment variables, register the webhook and pass the low-value live-payment/settlement checklist before advertising live online payments.
4. Reconnect the Vercel project to its Git repository so future pushes to the production branch trigger normal Git deployments. The current release was deployed from the merged Git commit, but the project did not report an active Git-linked project connection at release time.
5. Repair and test the GitHub Actions `SUPABASE_DB_URL` secret before the next CLI-driven production migration. The subscription migrations for this release were applied through the authenticated Supabase management connection because the GitHub database-URL workflow was failing authentication.
6. Monitor daily AI use, failed AI calls, support load, customer conversion and plan-limit rejections before changing the published caps.

Do not describe the current launch as automatic checkout, automatic debit, automatic renewal or provider-verified payment. The current Founder Console supports manual invoice issue and manual settlement verification only.
