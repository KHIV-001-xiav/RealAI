import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  emptyProfilePrefs,
  parseBusinessType,
  preferredPersonName,
  profileFromRow,
  type ProfilePrefs,
  type ShopBrand,
} from "./prefs";

export type SignedInPersonalisation = {
  userId: string;
  email: string;
  displayName: string;
  profile: ProfilePrefs;
  shop: ShopBrand;
};

const EMPTY_SHOP: ShopBrand = {
  organizationId: null,
  shopName: null,
  logoUrl: null,
  businessType: null,
  role: null,
};

export async function loadSignedInPersonalisation(): Promise<SignedInPersonalisation | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = await createClient();
    const { data: claimsData, error } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (error || typeof userId !== "string") return null;
    const email = typeof claimsData?.claims?.email === "string" ? claimsData.claims.email : "Signed-in account";

    const profileSelect = "display_name,avatar_url,favourite_apps,voice_preference,accent,text_size,notification_prefs,personalisation_card_dismissed";
    const [{ data: profileRow, error: profileError }, { data: memberships }] = await Promise.all([
      supabase.from("profiles").select(profileSelect).eq("id", userId).maybeSingle(),
      supabase.from("organization_members").select("organization_id, role").eq("user_id", userId).order("created_at", { ascending: true }),
    ]);

    let profile = emptyProfilePrefs();
    if (!profileError && profileRow) {
      profile = profileFromRow(profileRow as Record<string, unknown>);
    } else {
      const fallback = await supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle();
      profile = { ...emptyProfilePrefs(), displayName: fallback.data?.display_name ?? null };
    }

    const firstMembership = (memberships ?? [])[0];
    let shop = EMPTY_SHOP;
    if (firstMembership?.organization_id) {
      const orgResult = await supabase
        .from("organizations")
        .select("id,name,logo_url,business_type")
        .eq("id", firstMembership.organization_id)
        .eq("is_archived", false)
        .maybeSingle();
      if (!orgResult.error && orgResult.data) {
        shop = {
          organizationId: orgResult.data.id,
          shopName: orgResult.data.name,
          logoUrl: typeof orgResult.data.logo_url === "string" ? orgResult.data.logo_url : null,
          businessType: parseBusinessType(orgResult.data.business_type),
          role: firstMembership.role,
        };
      } else {
        const fallback = await supabase
          .from("organizations")
          .select("id,name")
          .eq("id", firstMembership.organization_id)
          .maybeSingle();
        shop = {
          organizationId: firstMembership.organization_id,
          shopName: fallback.data?.name ?? null,
          logoUrl: null,
          businessType: null,
          role: firstMembership.role,
        };
      }
    }

    return {
      userId,
      email,
      displayName: preferredPersonName(profile.displayName, email),
      profile,
      shop,
    };
  } catch {
    return null;
  }
}
