# XiAV Build Notes

## Workspace foundation
- Next.js App Router and TypeScript scaffold.
- Responsive XiAV navigation and workspace shell.
- Overview dashboard with sample operational indicators.
- Read-only Orders, Customers and Inventory views.
- AI worker capability map.
- Shared icons, currency formatter and searchable data table.
- Basic browser security headers and GitHub Actions quality workflow.

## Dashboard expansion
- Added Sales opportunity pipeline and follow-up priorities.
- Added Finance transaction preview and reconciliation status.
- Added Business Intelligence sample revenue chart and operating signals.
- Added Trade Network concept view for buyer requests and trade workflow stages.
- Added Settings overview for workspace, team permissions, integrations and security.
- Expanded sidebar navigation to cover all ten dashboard areas.

## Backend foundation draft
- Added a reviewed SQL schema for profiles, organisations, memberships, customers, products, orders, order items, stock movements and audit events.
- Enabled RLS in the schema for every public table and scoped policies through organisation memberships.
- Added explicit authenticated grants, column-level write grants, composite same-organisation foreign keys and append-only stock movement permissions.
- The schema is committed as a source draft only; it has not been applied to Supabase because the only project currently visible to the connected Supabase tools is inactive. Confirm and activate the intended project before applying it.

## Current limitations
- All visible business records and analytics are fictional sample data.
- No authentication, database, organisation isolation or persistent writes exist yet.
- No AI provider is connected; worker cards describe future modules.
- No messages, payments, lending decisions, supplier matching or third-party actions are executed.
- Do not enter real business or customer information into this prototype.

## Verification
The GitHub Actions workflow runs dependency installation, lint, TypeScript checking and production build. The dashboard expansion must pass CI before being treated as verified.

## Next engineering milestone
Connect Supabase only after its intended project is confirmed active. Implement organisations and memberships with Row Level Security and test tenant isolation before adding real business records.
