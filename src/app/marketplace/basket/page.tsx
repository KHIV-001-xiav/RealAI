import type { Metadata } from "next";
import { MarketplaceBasket } from "@/components/marketplace-basket";

export const metadata: Metadata = {
  title: "Your basket",
  description: "Review products from multiple XiAV businesses and send separate purchase requests to each seller.",
  robots: { index: false, follow: true },
};

export default function MarketplaceBasketPage() {
  return <MarketplaceBasket />;
}
