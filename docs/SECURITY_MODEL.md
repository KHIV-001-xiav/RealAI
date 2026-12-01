# XiAV Security Model

## Baseline
XiAV handles business records and may eventually coordinate commercial transactions. Security, privacy, and auditability are product requirements from the beginning.

## Identity and organisation boundaries
- Authenticate every user before private workspace access.
- Verify server-side JWT claims with Supabase Auth `getClaims()`; do not use `getSession()` as the server-side authorisation check.
- Never base roles or organisation permissions on user-editable `user_metadata`.
- Resolve organisation membership on the server.
- Never trust an organisation ID merely because it came from a browser request.
- Enforce tenant isolation with PostgreSQL RLS and server-side permission checks.
- Test access attempts across separate organisations.
- Use least-privilege roles and deny access by default.

## Audit integrity
- Audit history is append-only from the application API: authenticated clients can read permitted events but cannot insert, update, or delete them.
- Order creation and fulfilment-status events are written by private database triggers.
- Trigger functions use a fixed empty search path, validate the authenticated workspace actor, and revoke direct execution from API roles.
- Never accept client-supplied audit events as evidence that a business action occurred.

## AI security
- Models do not receive unrestricted database access.
- Retrieve only minimum authorised context.
- Treat messages, uploads, and external content as untrusted input.
- Validate each tool call with a typed schema and server-side permission check.
- Use allowlisted domain operations, not arbitrary SQL or code execution.
- Keep consequential actions behind human approval.
- Log the decision and execution path without storing secrets or unnecessary personal data.

## Integration security
Require server-side credentials and rotation; verified webhooks where supported; idempotency and replay protection; explicit organisation/channel mapping; rate limits and bounded retries; reconciliation and alerts; consent, retention, and disconnect behaviour.

## Sensitive actions
Require explicit human approval for payments and refunds; purchase commitments and binding trade terms; bulk external messages; lending or credit decisions; destructive changes and bulk exports; and changes to user access or security settings.

## Release gates
Before real business data is used, verify authentication and sessions; RLS through cross-tenant tests; role permissions in server actions; audit events; absence of secrets from browser bundles and repository history; backups and restore; privacy-safe logs; and security review for each integration.

The current sample-data interface is not a production environment and must not store real business information.
