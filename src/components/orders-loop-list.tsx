import { OrderLoopPanel, type OrderLoopInfo } from "@/components/order-loop-panel";

export function OrdersLoopList({ orders }: { orders: OrderLoopInfo[] }) {
  const ready = orders.filter((order) => ["confirmed", "processing", "fulfilled"].includes(order.status));
  if (ready.length === 0) return null;
  return (
    <section className="module-page">
      <div className="module-page-heading">
        <div>
          <p className="eyebrow">AFTER THE SALE</p>
          <h2>Receipts, riders and buyer confirmation</h2>
          <p className="muted">Share the receipt, pick drop-off on the map, then let the buyer confirm.</p>
        </div>
      </div>
      {ready.map((order) => (
        <article key={order.id} className="loop-card">
          <strong>{order.order_number}</strong>
          <OrderLoopPanel order={order} />
        </article>
      ))}
    </section>
  );
}
