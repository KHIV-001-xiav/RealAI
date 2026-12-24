"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { resolveCurrency } from "@/lib/money/currency";

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function fail(code: string): never {
  redirect("/dashboard/storefront?error=" + code);
}

export async function saveStorefrontSettings(formData: FormData): Promise<void> {
  if (!isSupabaseConfigured()) fail("not-configured");

  const organizationId = readText(formData, "organization_id");
  const storeName = readText(formData, "store_name");
  const rawSlug = readText(formData, "store_slug").toLowerCase();
  const storeSlug = rawSlug.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const description = readText(formData, "description");
  const rawPhone = readText(formData, "whatsapp_phone");
  const whatsappPhone = rawPhone ? rawPhone.replace(/\D/g, "") : null;
  const isPublished = readText(formData, "is_published") === "true";

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId)) {
    fail("invalid-workspace");
  }
  if (
    storeName.length < 2 || storeName.length > 120 ||
    storeSlug.length < 2 || storeSlug.length > 80 ||
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(storeSlug) ||
    description.length > 500 ||
    (whatsappPhone !== null && !/^[0-9]{8,15}$/.test(whatsappPhone))
  ) {
    fail("invalid-details");
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || !userId) redirect("/login");

  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (membershipError || !membership) fail("workspace-access");
  if (!["owner", "admin", "manager"].includes(membership.role)) fail("role");

  const { data: organization, error: organizationError } = await supabase
    .from("organizations")
    .select("default_currency,is_archived")
    .eq("id", organizationId)
    .maybeSingle();

  if (organizationError || !organization) fail("workspace-access");
  if (organization.is_archived) fail("workspace-archived");

  const { error } = await supabase.from("storefront_settings").upsert(
    {
      organization_id: organizationId,
      store_slug: storeSlug,
      store_name: storeName,
      description,
      whatsapp_phone: whatsappPhone,
      currency: resolveCurrency(organization.default_currency),
      is_published: isPublished,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "organization_id" },
  );

  if (error) fail(error.code === "23505" ? "slug-taken" : "save");

  revalidatePath("/dashboard/storefront");
  revalidatePath("/store/" + storeSlug);
  redirect("/dashboard/storefront?saved=1");
}
