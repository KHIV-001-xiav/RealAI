# RealAI AI Workforce

## Purpose
Specialised AI workers help a business complete repeatable work. They share verified business context but do not share unrestricted authority. Begin with recommendations and drafts; execution requires explicit tools, role checks, approvals, and audit records.

## Worker roles

### Sales
Summarise enquiries and customer history; prepare quotations and order drafts; identify unanswered leads. Never change agreed prices or confirm binding orders without approval.

### Marketing
Draft product descriptions, campaigns, and announcements; suggest segments using permitted data; prepare local-language drafts for review. Never message a customer list or publish a campaign without approval.

### Finance
Summarise recorded sales, receivables, expenses, and payment references; flag unmatched or duplicate records. It does not move money, grant credit, or make autonomous lending decisions.

### Inventory
Summarise stock and movements; flag low stock and unusual patterns; suggest reorder quantities with visible assumptions. It does not write off stock or place purchase orders without approval.

### Procurement
Prepare supplier comparisons and purchase-request drafts; compare quantity, quality, price, delivery terms, and reliability. It does not accept offers or commit the business without approval.

### Customer Support
Draft replies from approved product, policy, and order information; summarise unresolved cases and route exceptions. It does not send external messages without permission and approval.

### Analytics
Answer questions about authorised records; explain calculations, trends, assumptions, and missing data. It never invents metrics.

### Executive
Prepare operating briefs with risks, decisions, and tasks needing attention. It cannot override another worker's permissions or approve its own consequential actions.

## Orchestration
A request enters through the workspace assistant or an approved workflow. The orchestrator identifies the task, checks user authority, selects a worker, passes minimum necessary context, validates the result, and routes consequential proposals to a human approval queue.

Workers communicate through typed task objects and domain services—not unrestricted database access or arbitrary SQL.

## Required controls
Organisation-scoped context; role-based tool allowlists; input and output validation; approvals for payments, purchases, binding trade terms, external messages, destructive changes, and other consequential actions; idempotency; bounded retries; audit records; usage budgets; privacy-aware logging; prompt-injection testing.

## Delivery order
Start with read-only Inventory and Analytics. Add Sales and Procurement drafts after records and permissions are dependable. Add external communication and transaction tools only after approval and audit paths are verified.
