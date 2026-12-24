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
}): TimelineStep[] {
  const ordered = ["confirmed", "processing", "fulfilled"].includes(input.status);
  const riderOnWay = input.deliveryStatus === "picked_up" || input.deliveryStatus === "delivered";
  const delivered = input.deliveryStatus === "delivered" || input.status === "fulfilled";
  return [
    { id: "ordered", label: "Ordered", done: input.status !== "draft" && input.status !== "cancelled" },
    { id: "receipt", label: "Receipt sent", done: input.receiptSent },
    { id: "rider", label: "Rider on the way", done: riderOnWay },
    { id: "delivered", label: "Delivered", done: delivered },
    { id: "buyer", label: "Buyer confirmed", done: input.buyerConfirmed },
  ];
}

export function supplyTimeline(status: string): TimelineStep[] {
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
  return [
    { id: "drafted", label: "Drafted", done: current >= 1 },
    { id: "approved", label: "Approved", done: current >= 2 },
    { id: "sent", label: "Sent to supplier", done: current >= 3 },
    { id: "accepted", label: "Accepted", done: current >= 4 || status === "received" },
    { id: "received", label: "Received", done: status === "received" },
  ];
}
