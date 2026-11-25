"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/supabase/workspace";

export async function createCustomer(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const businessName = String(formData.get("businessName") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const notes = String(formData.get("notes") ?? "").trim();

  if (name.length < 1 || name.length > 160 ||
      businessName.length > 160 || phone.length > 40 ||
      email.length > 254 || notes.length > 4000) {
    redirect("/customers?error=details");
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    redirect("/customers?error=email");
  }

  const { supabase, userId, workspace, role } = await getWorkspaceContext();
  if (!userId || !workspace) redirect("/login");
  if (!["owner", "admin", "manager", "staff"].includes(role ?? "")) {
    redirect("/customers?error=permission");
  }

  const { error } = await supabase.from("customers").insert({
    organization_id: workspace.id,
    name,
    business_name: businessName || null,
    phone: phone || null,
    email: email || null,
    notes: notes || null
  });

  if (error) {
    console.error("XiAV customer creation failed:", error.message);
    redirect("/customers?error=save");
  }

  revalidatePath("/customers");
  revalidatePath("/");
  redirect("/customers?created=1");
}
