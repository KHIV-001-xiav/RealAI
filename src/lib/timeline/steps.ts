export type TimelineStep = {
  id: string;
  label: string;
  done: boolean;
};

export function orderTimeline(input: {
  status: string;
  receiptSent: boolean;
  deliveryStatus: string | null;
  buyerConfirmed: boolean;
  labels?: { ordered: string; receipt: string; rider: string; delivered: string; buyer: string };
}): TimelineStep[] {
  const ordered = ["confirmed", "processing", "fulfilled"].includes(input.status);
  const riderOnWay = input.deliveryStatus === "picked_up" || input.deliveryStatus === "delivered";
  const delivered = input.deliveryStatus === "delivered" || input.status === "fulfilled";
  const labels = input.labels ?? {
    ordered: "Ordered",
    receipt: "Receipt sent",
    rider: "Rider on the way",
    delivered: "Delivered",
    buyer: "Buyer confirmed",
  };
  return [
    { id: "ordered", label: labels.ordered, done: input.status !== "draft" && input.status !== "cancelled" },
    { id: "receipt", label: labels.receipt, done: input.receiptSent },
    { id: "rider", label: labels.rider, done: riderOnWay },
    { id: "delivered", label: labels.delivered, done: delivered },
    { id: "buyer", label: labels.buyer, done: input.buyerConfirmed },
  ];
}

export function supplyTimeline(status: string, labels?: {
  drafted: string;
  approved: string;
  sent: string;
  accepted: string;
  received: string;
}): TimelineStep[] {
  const rank: Record<string, number> = {
    drafted: 1,
    waiting_ok: 1,
    approved: 2,
    sent: 3,
    accepted: 4,
    received: 5,
    declined: 3,
    no_reply: 3,
    cancelled: 0,
  };
  const current = rank[status] ?? 0;
  const copy = labels ?? {
    drafted: "Drafted",
    approved: "Approved",
    sent: "Sent to supplier",
    accepted: "Accepted",
    received: "Received",
  };
  return [
    { id: "drafted", label: copy.drafted, done: current >= 1 },
    { id: "approved", label: copy.approved, done: current >= 2 },
    { id: "sent", label: copy.sent, done: current >= 3 },
    { id: "accepted", label: copy.accepted, done: current >= 4 || status === "received" },
    { id: "received", label: copy.received, done: status === "received" },
  ];
}
