"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";

export type CreateCustomerState = {
  error?: string;
  success?: string;
};

export async function createCustomerAction(
  _previousState: CreateCustomerState,
  formData: FormData
): Promise<CreateCustomerState> {
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const notes = String(formData.get("notes") ?? "").trim();

  if (name.length < 1 || name.length > 160) {
    return { error: "Enter a customer name between 1 and 160 characters." };
  }
  if (phone.length > 40) {
    return { error: "The phone number is too long." };
  }
  if (email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return { error: "Enter a valid email address." };
  }
  if (notes.length > 2000) {
    return { error: "Notes must be 2,000 characters or fewer." };
  }

  const membership = await getActiveWorkspace();
  if (!membership.authenticated) return { error: "Your session has expired. Sign in again." };
  if (membership.error || !membership.workspace) {
    return { error: "Your business workspace could not be verified. Refresh the page and retry." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("customers").insert({
    organisation_id: membership.workspace.id,
    name,
    phone: phone || null,
    email: email || null,
    notes: notes || null
  });

  if (error) {
    return { error: "The customer could not be saved. Check your workspace permissions and try again." };
  }

  revalidatePath("/customers");
  return { success: "Customer saved to your business workspace." };
}
