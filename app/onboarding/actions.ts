"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function slugify(value: string) {
  const slug = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 58);

  return slug || "business";
}

export async function createOrganization(formData: FormData) {
  const name = String(formData.get("businessName") ?? "").trim();
  const displayName = String(formData.get("ownerName") ?? "").trim();
  const countryCode = String(formData.get("countryCode") ?? "UG").trim().toUpperCase();
  const currency = String(formData.get("currency") ?? "UGX").trim().toUpperCase();

  if (name.length < 2 || name.length > 120 || displayName.length < 1 || displayName.length > 120) {
    redirect("/onboarding?error=details");
  }

  if (!/^[A-Z]{2}$/.test(countryCode) || !/^[A-Z]{3}$/.test(currency)) {
    redirect("/onboarding?error=location");
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (claimsError || typeof userId !== "string") {
    redirect("/login");
  }

  const { data: existingOrganizations, error: lookupError } = await supabase
    .from("organizations")
    .select("id")
    .limit(1);

  if (lookupError) {
    redirect("/onboarding?error=workspace");
  }

  if (existingOrganizations && existingOrganizations.length > 0) {
    redirect("/");
  }

  const { data: existingProfile, error: profileLookupError } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

  if (profileLookupError) {
    redirect("/onboarding?error=profile");
  }

  const profileResult = existingProfile
    ? await supabase.from("profiles").update({ display_name: displayName }).eq("id", userId)
    : await supabase.from("profiles").insert({ id: userId, display_name: displayName });

  if (profileResult.error) {
    redirect("/onboarding?error=profile");
  }

  const slug = `${slugify(name)}-${userId.slice(0, 12)}`;
  const { error: organizationError } = await supabase.from("organizations").insert({
    name,
    slug,
    country_code: countryCode,
    default_currency: currency,
    created_by: userId
  });

  if (organizationError) {
    redirect("/onboarding?error=organization");
  }

  // The database trigger atomically adds the signed-in creator as the first owner.
  redirect("/");
}
