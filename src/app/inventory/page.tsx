import { redirect } from "next/navigation";

/**
 * Backwards-compatible route for older XiAV bookmarks and installed shortcuts.
 * The current dashboard navigation lives at /dashboard/inventory.
 */
export default function LegacyInventoryPage(): never {
  redirect("/dashboard/inventory");
}
