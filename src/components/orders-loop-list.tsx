"use client";

import { OrderLoopPanel, type OrderLoopInfo } from "@/components/order-loop-panel";
import { useI18n } from "@/components/i18n-provider";

export function OrdersLoopList({ orders }: { orders: OrderLoopInfo[] }) {
  const { t } = useI18n();
  const ready = orders.filter((order) => ["confirmed", "processing", "fulfilled"].includes(order.status));
  if (ready.length === 0) return null;
  return (
    <section className="module-page">
      <div className="module-page-heading">
        <div>
          <p className="eyebrow">{t("ordersLoop.eyebrow")}</p>
          <h2>{t("ordersLoop.title")}</h2>
          <p className="muted">{t("ordersLoop.help")}</p>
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
