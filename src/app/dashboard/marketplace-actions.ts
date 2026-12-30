"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const maxFileBytes = 8 * 1024 * 1024;

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}
function fail(code: string): never {
  redirect("/dashboard/marketplace?error=" + encodeURIComponent(code));
}

export async function submitMarketplaceVerification(formData: FormData): Promise<void> {
  if (!isSupabaseConfigured()) fail("not-configured");

  const organizationId = text(formData, "organization_id");
  const legalBusinessName = text(formData, "legal_business_name");
  const businessType = text(formData, "business_type");
  const verificationType = text(formData, "verification_type");
  const referenceNumber = text(formData, "reference_number");
  const contactPhone = text(formData, "contact_phone");
  const document = formData.get("document");

  if (!UUID.test(organizationId)) fail("invalid-workspace");
  if (legalBusinessName.length < 2 || legalBusinessName.length > 180) fail("invalid-business-name");
  if (businessType.length < 2 || businessType.length > 80) fail("invalid-business-type");
  if (!["business_registration", "trading_license", "local_business_letter"].includes(verificationType)) fail("invalid-document-type");
  if (referenceNumber.length > 80 || !/^[0-9+() .-]{8,24}$/.test(contactPhone)) fail("invalid-contact");
  if (!(document instanceof File) || document.size <= 0 || document.size > maxFileBytes || !allowedTypes.has(document.type)) {
    fail("invalid-document");
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") redirect("/login");

  const [membershipResult, organizationResult, pendingResult, profileResult] = await Promise.all([
    supabase.from("organization_members")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.from("organizations")
      .select("id,name,country_code,business_type,is_archived")
      .eq("id", organizationId)
      .maybeSingle(),
    supabase.from("marketplace_seller_verifications")
      .select("id,status")
      .eq("organization_id", organizationId)
      .eq("status", "pending_review")
      .maybeSingle(),
    supabase.from("business_network_profiles")
      .select("organization_id")
      .eq("organization_id", organizationId)
      .maybeSingle(),
  ]);

  if (membershipResult.error || !membershipResult.data) fail("workspace-access");
  if (!["owner", "admin", "manager"].includes(membershipResult.data.role)) fail("role");
  if (organizationResult.error || !organizationResult.data || organizationResult.data.is_archived) fail("workspace-access");
  if (pendingResult.data) fail("already-pending");
  if (pendingResult.error && pendingResult.error.code !== "PGRST116") fail("load-failed");

  const org = organizationResult.data;
  const profileWrite = profileResult.data
    ? await supabase.from("business_network_profiles")
        .update({ public_name: org.name })
        .eq("organization_id", organizationId)
    : await supabase.from("business_network_profiles").insert({
        organization_id: organizationId,
        public_name: org.name,
        about: "",
        country_code: org.country_code,
        district: "",
        city: "",
        operating_areas: [],
        is_published: false,
        accepts_demand: false,
      });
  if (profileResult.error || profileWrite.error) fail("profile-setup");

  const extension = document.type === "application/pdf"
    ? "pdf"
    : document.type === "image/jpeg" ? "jpg"
    : document.type === "image/png" ? "png" : "webp";
  const objectPath = `${organizationId}/${userId}/${randomUUID()}.${extension}`;
  const bytes = new Uint8Array(await document.arrayBuffer());
  const { error: uploadError } = await supabase.storage
    .from("marketplace-verification-documents")
    .upload(objectPath, bytes, { contentType: document.type, upsert: false });
  if (uploadError) fail("upload-failed");

  const { error: insertError } = await supabase.from("marketplace_seller_verifications").insert({
    organization_id: organizationId,
    submitted_by: userId,
    legal_business_name: legalBusinessName,
    business_type: businessType,
    verification_type: verificationType,
    reference_number: referenceNumber,
    contact_phone: contactPhone,
    document_path: objectPath,
    status: "pending_review",
  });
  if (insertError) fail(insertError.code === "23505" ? "already-pending" : "submit-failed");

  revalidatePath("/dashboard/marketplace");
  revalidatePath("/founder/marketplace-verifications");
  redirect("/dashboard/marketplace?submitted=1");
}
