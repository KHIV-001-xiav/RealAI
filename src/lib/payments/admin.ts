import { createServiceRoleClient } from "@/lib/supabase/service-role";

/** Server-only service client with a payments-specific request header. */
export function createPaymentAdminClient() {
  return createServiceRoleClient({ "X-XiAV-Service": "payments" });
}

export function getPaymentsSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) throw new Error("NEXT_PUBLIC_SITE_URL is not configured.");

  const parsed = new URL(raw);
  if (parsed.protocol !== "https:" && process.env.NODE_ENV === "production") {
    throw new Error("Payment callback URLs must use HTTPS in production.");
  }
  return parsed.origin;
}
