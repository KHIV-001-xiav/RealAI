export const salesLeads = [
  { reference: "LEAD-024", business: "Greenline Stores", contact: "Retail chain", source: "WhatsApp", value: 2400000, stage: "Proposal", stageTone: "info" },
  { reference: "LEAD-023", business: "Kampala Wholesale", contact: "Distributor", source: "Referral", value: 6800000, stage: "Negotiation", stageTone: "warning" },
  { reference: "LEAD-022", business: "Mirembe Traders", contact: "Retailer", source: "Walk-in", value: 950000, stage: "Qualified", stageTone: "success" },
  { reference: "LEAD-021", business: "Eastgate Supplies", contact: "Wholesaler", source: "Phone", value: 4200000, stage: "New lead", stageTone: "neutral" },
  { reference: "LEAD-020", business: "Lakeside Distributors", contact: "Distributor", source: "Referral", value: 7300000, stage: "Negotiation", stageTone: "warning" }
] as const;

export const transactions = [
  { reference: "TX-2081", description: "Customer payment · OR-1048", date: "25 Nov 2026", category: "Incoming", amount: 840000, status: "Recorded", statusTone: "success" },
  { reference: "TX-2080", description: "Supplier settlement · Maize flour", date: "25 Nov 2026", category: "Outgoing", amount: -520000, status: "Needs matching", statusTone: "warning" },
  { reference: "TX-2079", description: "Customer payment · OR-1046", date: "24 Nov 2026", category: "Incoming", amount: 475000, status: "Recorded", statusTone: "success" },
  { reference: "TX-2078", description: "Delivery and transport", date: "24 Nov 2026", category: "Outgoing", amount: -115000, status: "Recorded", statusTone: "success" },
  { reference: "TX-2077", description: "Customer payment · OR-1045", date: "24 Nov 2026", category: "Incoming", amount: 2180000, status: "Pending review", statusTone: "warning" }
] as const;

export const revenueSeries = [
  { label: "Jun", amount: 42 },
  { label: "Jul", amount: 55 },
  { label: "Aug", amount: 48 },
  { label: "Sep", amount: 68 },
  { label: "Oct", amount: 76 },
  { label: "Nov", amount: 92 }
] as const;

export const tradeRequests = [
  { reference: "TR-001", commodity: "Maize grain", buyer: "Regional miller", quantity: "50 tonnes", corridor: "Kampala → Nairobi", stage: "Supplier matching", tone: "blue" },
  { reference: "TR-002", commodity: "Cassava flour", buyer: "Food processor", quantity: "20 tonnes", corridor: "Gulu → Kampala", stage: "Quote review", tone: "amber" },
  { reference: "TR-003", commodity: "Beans", buyer: "Wholesale distributor", quantity: "15 tonnes", corridor: "Mbale → Kampala", stage: "New request", tone: "green" }
] as const;
