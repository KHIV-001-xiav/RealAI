"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireFounder } from "@/lib/platform/founder-auth";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function reviewMarketplaceVerification(formData: FormData): Promise<void> {
  const founder = await requireFounder();
  const verificationId = formData.get("verification_id");
  const status = formData.get("status");
  const note = formData.get("review_note");
  const verificationIdText = typeof verificationId === "string" ? verificationId : "";
  const statusText = typeof status === "string" ? status : "";
  const noteText = typeof note === "string" ? note.trim() : "";

  if (!UUID.test(verificationIdText) || !["approved", "rejected"].includes(statusText) || noteText.length > 500) {
    redirect("/founder/marketplace-verifications?error=invalid");
  }

  const admin = createPlatformAdminClient();
  const { error } = await admin.rpc("review_marketplace_seller_verification", {
    p_verification_id: verificationIdText,
    p_status: statusText,
    p_review_note: noteText,
    p_reviewer_id: founder.userId,
  });

  if (error) {
    redirect("/founder/marketplace-verifications?error=review-failed");
  }

  revalidatePath("/founder/marketplace-verifications");
  revalidatePath("/marketplace");
  revalidatePath("/dashboard/marketplace");
  redirect("/founder/marketplace-verifications?reviewed=1");
}
