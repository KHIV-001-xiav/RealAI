# XiAV Build Notes

## Added in the workspace foundation
- Next.js App Router and TypeScript scaffold.
- Responsive XiAV navigation and workspace shell.
- Overview page with sample operational indicators.
- Searchable, read-only customer, order and inventory views.
- AI worker capability map with planned status labels.
- Shared icons, currency formatter and demo records.
- Basic browser security headers.
- GitHub Actions workflow for linting, type-checking and production build.

## Current limitations
- All visible business records are fictional sample data.
- No authentication, database, organisation isolation or persistent writes exist yet.
- No AI provider is connected; worker cards describe future modules.
- No messages, payments, lending decisions or third-party actions are executed.
- Do not enter real business or customer information into this prototype.

## Verification
The scaffold is committed to a feature branch. The CI workflow must pass before this work is treated as verified. This editing environment did not run npm installation or execute a local build.

## Next step
Introduce Supabase in a separate change: define organisations and memberships, enable Row Level Security, and test tenant isolation before adding real business records.
