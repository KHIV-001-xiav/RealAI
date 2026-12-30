# RealAI Product Vision

## 1. Vision

Give African businesses an intelligent operating system that helps them understand what is happening, decide what to do next, and carry out routine work safely.

RealAI should become more than a chatbot. It should connect business information, workflows, people, and specialised AI workers through one dependable operating layer.

## 2. The problem

Many small and growing businesses coordinate operations through a mixture of WhatsApp messages, phone calls, notebooks, spreadsheets, mobile-money messages, cash and separate applications. Some keep paper or phone records; others rely on memory or a mix of both. The problem is not that every business has no records. It is that the activity is scattered across channels and is difficult to reconcile into one dependable view. Owners struggle to answer basic questions:

- Which customers have unpaid orders?
- What stock is running low?
- Which products are selling fastest?
- What should we reorder, and when?
- Which customer needs a follow-up today?

The first product should make these answers easier without forcing a business to replace every tool it already uses.

**Operating reality to design around**
- Customer enquiries and orders may begin in WhatsApp, phone calls or face-to-face conversations.
- Money may arrive through cash, MTN MoMo, Airtel Money or a bank transfer. A message or screenshot from a customer is useful evidence, but is not the same as a provider-verified payment.
- Sales, expenses, stock and supplier debts may be recorded in notebooks, SMS, phone notes or spreadsheets.
- One owner and a very small team often cover sales, purchasing, stock, customer service and bookkeeping. XiAV should reduce administration rather than add a new job or a large menu system.

XiAV's role is to sit above these existing habits and turn business activity into structured, searchable records. Capture should be possible by voice or simple text first, with channel integrations added only where they reduce work. Every uncertain record should be reviewable. A captured payment report must remain distinct from a verified payment, and recording a sale must not silently create an order, deduct stock or settle an invoice.

## 3. Initial customer

Start with a small business that sells physical products and regularly handles customer enquiries, orders, stock, and payments. Examples include wholesalers, distributors, shops, and agricultural input or produce traders.

We should interview real operators before locking the first industry or workflow.

## 4. First MVP: Business Command Centre

The MVP will provide one workspace with:

- **Overview:** daily sales, open orders, low-stock alerts, and recent activity.
- **Customers:** searchable customer records and contact history.
- **Products and inventory:** product catalogue, quantities, and stock movements.
- **Orders:** create and track orders through clear statuses.
- **AI assistant:** answer questions using authorised workspace data and suggest next actions.
- **Approvals:** require a person to approve consequential actions before execution.

The first AI capability should be read-only business intelligence: for example, “Which products are running low?” or “Show me orders that need attention.” Later, carefully permissioned actions can be added.

## 5. Channel-first operating layer

XiAV should not ask a shop owner to move every customer into a new chat app or stop using mobile money. The first integration priority is to capture and organize the information that already exists.

- **WhatsApp:** begin with safe click-to-chat sharing and owner-controlled message drafts. Add inbound WhatsApp Business messaging later through an approved business account, explicit consent, webhook verification, duplicate-message protection and human handoff. Do not scrape personal chats or read a phone's private messages.
- **Mobile money:** support a clear payment record with provider, amount, date, transaction reference and verification state. Manual entry or a customer screenshot is "reported", not "verified". Only a trusted provider status response or reconciled statement can mark a transfer verified.
- **Informal records:** make voice and text capture faster than opening a spreadsheet. Start with sales, expenses, customer balances, stock receipts and supplier payables; let the owner review extracted details before they are saved.
- **Small teams:** design around one owner and a few staff, with simple workspace roles and approvals rather than seat-heavy enterprise administration.
- **Unreliable connectivity:** allow the user to keep working when the network drops, clearly showing what is saved locally, pending sync or confirmed in the database. Never say a write succeeded before the server confirms it.

## 5. What we will not build first

- A full accounting or banking system.
- Autonomous payments or lending decisions.
- A broad marketplace for every African industry before the first buyer and supplier workflows are validated.
- A collection of disconnected AI chatbots.
- Complex integrations before the core workflow is useful.

## 6. Product principles

- **Useful before impressive:** solve a frequent, measurable problem.
- **Human control:** AI recommends; authorised people approve important actions.
- **Trust by design:** tenant isolation, least privilege, audit trails, and secure secrets.
- **Accessible:** responsive on mobile and desktop, lightweight, and clear.
- **Locally grounded:** learn from actual business practices and support regional needs over time.

## 7. How we will measure progress

Early measures should include:
- Time needed to record and find an order.
- Accuracy of stock records.
- Time needed to identify overdue or at-risk orders.
- Weekly active businesses and repeat usage.
- Whether users would pay to keep using the product.

## 8. Open product questions

Before expanding scope, validate:
1. Which business segment has the most urgent problem?
2. What workflow currently causes the greatest loss of time or money?
3. What records do businesses already keep, and in what format?
4. Which communication and payment channels are essential in the first market?
5. What price would be affordable and sustainable?


## 9. Next product layer: Demand-driven Trade Network

The next product layer connects customer demand with business supply. It should not depend on customers searching through long lists of businesses. A buyer describes a need; businesses publish the products, quantities and locations they can serve; XiAV finds relevant suppliers and helps both sides exchange quotations.

Start with wholesale and agricultural trade in Uganda, while designing the data model to support other African markets and product categories. Validate the first categories with real buyers and suppliers rather than assuming one catalogue fits every market.

The matching system should consider:
- Product and category relevance.
- Quantity available and minimum order size.
- Indicative price and the buyer's stated budget.
- Supplier location, buyer destination and service area.
- Preparation or delivery lead time.

The first network milestone uses transparent deterministic ranking. A later AI layer may interpret informal, multilingual or voice-based demand, but it must not invent stock, prices, trust scores or supplier commitments.

### Network trust rules

- Businesses explicitly opt in before their supply is discoverable.
- Suppliers must keep listing quantities, prices and lead times current.
- Buyer contact details remain private until a separate, explicit contact-sharing step is implemented.
- A match or quotation is not an order, payment, reservation or delivery commitment.
- Business verification, reviews, dispute handling, messaging, payments and logistics each require their own evidence, permissions and safeguards.

## 10. One business system, one connected marketplace

XiAV serves two connected jobs:

- **Business operating system:** each seller tracks customers, products, stock, orders, sales, expenses, payments, suppliers, staff and daily decisions in one workspace. The AI reads authorised business records, prepares work and waits for approval before consequential changes.
- **Marketplace:** buyers discover published supply, describe demand, compare quotations and create trade agreements with sellers. Marketplace activity should flow into each seller's existing orders, inventory and payment records, rather than creating a disconnected second business system.

The same payment layer should serve storefront orders and marketplace trades. Each seller connects its own approved merchant account. Buyers see only methods enabled for that seller, market and currency. An order is marked paid only after the provider confirms it server-to-server. A buyer-confirmed marketplace trade creates a seller-side unpaid order; payment, dispatch and receipt remain separate states. XiAV does not pool customer funds or pay out suppliers in this phase.

Start with retailers and wholesalers in Uganda, then validate Kenya and wider East African payment and trade flows with real businesses. Uganda checkout should route UGX to enabled MTN MoMo/Airtel Money and card options; Kenyan M-Pesa belongs to KES checkout, not a UGX payment link. Expand by country and provider capability rather than assuming all African markets share one payment rail.

