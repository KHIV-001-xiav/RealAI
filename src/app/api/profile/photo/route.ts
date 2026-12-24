import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
function isTrustedPhotoRequest(request: Request): boolean {
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  if (!host || !origin) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
import { canEditShopBrand, isPublicStorageUrl } from "@/lib/profile/prefs";
import { PHOTO_MAX_BYTES } from "@/lib/profile/crop-image";

export const runtime = "nodejs";
export const maxDuration = 30;

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function jsonError(message: string, status: number, detail?: string) {
  return NextResponse.json(
    { ok: false, error: message, detail: detail ?? null },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!isTrustedPhotoRequest(request)) {
    return jsonError("Please refresh XiAV and try again.", 403);
  }
  if (!isSupabaseConfigured()) {
    return jsonError("XiAV is not connected yet. Please try again later.", 503);
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") {
    return jsonError("Please sign in again.", 401);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("XiAV could not read that photo.", 400);
  }

  const kind = form.get("kind") === "logo" ? "logo" : "avatar";
  const organizationId = typeof form.get("organizationId") === "string" ? String(form.get("organizationId")) : "";
  const file = form.get("photo");
  if (!(file instanceof Blob) || file.size <= 0) {
    return jsonError("Please choose a photo first.", 400);
  }
  if (file.size > PHOTO_MAX_BYTES) {
    return jsonError("That photo is too large. Try a smaller picture.", 413);
  }
  const contentType = file.type && ALLOWED_TYPES.has(file.type) ? file.type : "image/jpeg";

  let bucket: "avatars" | "shop-logos" = "avatars";
  let folder = userId;
  if (kind === "logo") {
    if (!organizationId) return jsonError("Please choose a shop first.", 400);
    const { data: membership } = await supabase
      .from("organization_members")
      .select("role")
      .eq("organization_id", organizationId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!canEditShopBrand(membership?.role)) {
      return jsonError("Only the owner or admin can change the shop logo.", 403);
    }
    bucket = "shop-logos";
    folder = organizationId;
  }

  const path = folder + "/" + crypto.randomUUID() + ".jpg";
  const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file, {
    contentType,
    upsert: false,
  });
  if (uploadError) {
    console.error("XiAV photo upload failed", uploadError);
    return jsonError("XiAV could not save that photo.", 502, uploadError.message);
  }

  const publicUrl = supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  if (!isPublicStorageUrl(publicUrl, bucket)) {
    console.error("XiAV photo URL was not a public storage URL", publicUrl);
    return jsonError("XiAV could not save that photo.", 500, publicUrl);
  }

  if (kind === "avatar") {
    const { error } = await supabase.from("profiles").update({ avatar_url: publicUrl }).eq("id", userId);
    if (error) {
      console.error("XiAV avatar URL save failed", error);
      return jsonError("XiAV could not save that photo.", 502, error.message);
    }
  } else {
    const { error } = await supabase.from("organizations").update({ logo_url: publicUrl }).eq("id", organizationId);
    if (error) {
      console.error("XiAV shop logo URL save failed", error);
      return jsonError("XiAV could not save that photo.", 502, error.message);
    }
  }

  return NextResponse.json(
    { ok: true, url: publicUrl },
    { headers: { "Cache-Control": "no-store" } },
  );
}
