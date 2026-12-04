"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function createWorkspaceAction(formData: FormData): Promise<void> {
  if (!isSupabaseConfigured()) {
    redirect("/dashboard?issue=setup");
  }

  const nameValue = formData.get("name");
  const name = typeof nameValue === "string" ? nameValue.trim() : "";

  if (name.length < 2 || name.length > 120) {
    redirect("/dashboard?issue=workspace");
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims?.sub) {
    redirect("/login");
  }

  const { data: existingWorkspaces, error: duplicateCheckError } = await supabase
    .from("organizations")
    .select("id")
    .eq("name", name)
    .eq("is_archived", false)
    .limit(1);

  if (duplicateCheckError) {
    redirect("/dashboard?issue=workspace");
  }
  if (existingWorkspaces && existingWorkspaces.length > 0) {
    redirect("/dashboard?issue=duplicate");
  }

  const baseSlug =
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 36) || "business";

  const { error } = await supabase.from("organizations").insert({
    name,
    slug: baseSlug + "-" + randomUUID().slice(0, 8),
    country_code: "UG",
    default_currency: "UGX",
    created_by: claimsData.claims.sub,
  });

  if (error) {
    redirect("/dashboard?issue=workspace");
  }

  // The existing database trigger adds the creator as the workspace owner.
  redirect("/dashboard?created=1");
}