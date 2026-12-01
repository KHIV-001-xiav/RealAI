"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CreateOrganisationState = { error?: string };

const countrySettings: Record<string, { timezone: string }> = {
  UG: { timezone: "Africa/Kampala" },
  KE: { timezone: "Africa/Nairobi" },
  TZ: { timezone: "Africa/Dar_es_Salaam" },
  RW: { timezone: "Africa/Kigali" },
  NG: { timezone: "Africa/Lagos" },
  GH: { timezone: "Africa/Accra" }
};

export async function createOrganisationAction(
  _previousState: CreateOrganisationState,
  formData: FormData
): Promise<CreateOrganisationState> {
  const name = String(formData.get("name") ?? "").trim();
  const currency = String(formData.get("currency") ?? "").trim().toUpperCase();
  const countryCode = String(formData.get("country") ?? "").trim().toUpperCase();
  const country = countrySettings[countryCode];

  if (name.length < 2 || name.length > 120) {
    return { error: "Enter a business name between 2 and 120 characters." };
  }
  if (!/^[A-Z]{3}$/.test(currency)) {
    return { error: "Choose a valid three-letter currency code." };
  }
  if (!country) {
    return { error: "Choose a supported country for this workspace." };
  }

  try {
    const supabase = await createClient();
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    const subject = claimsData?.claims?.sub;

    if (claimsError || typeof subject !== "string" || !subject) {
      return { error: "Your session has expired. Sign in again and retry." };
    }

    const { error } = await supabase.rpc("create_organisation_with_owner", {
      p_name: name,
      p_currency: currency,
      p_country_code: countryCode,
      p_timezone: country.timezone
    });

    if (error) {
      return { error: "XiAV could not create the workspace. Confirm the reviewed schema has been installed, then try again." };
    }
  } catch {
    return { error: "XiAV could not reach the workspace service. Please try again." };
  }

  redirect("/workspace");
}
