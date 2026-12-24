export type LauncherBadges = {
  approvals: number | null;
  orders: number | null;
  stock: number | null;
};

export function badgeForApp(appId: string, badges: LauncherBadges): number | null {
  if (appId === "approvals") return badges.approvals;
  if (appId === "orders") return badges.orders;
  if (appId === "inventory") return badges.stock;
  return null;
}
