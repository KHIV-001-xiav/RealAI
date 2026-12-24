import type { MetadataRoute } from "next";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://xiav.business").replace(/\/$/, "");

// Rebuild the sitemap at most hourly so newly published storefronts appear.
export const revalidate = 3600;

async function publishedStorefronts(): Promise<MetadataRoute.Sitemap> {
  if (!isSupabaseConfigured()) return [];
  try {
    // Anonymous client: RLS only exposes published storefronts to the public.
    const supabase = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data, error } = await supabase
      .from("storefront_settings")
      .select("store_slug,updated_at")
      .eq("is_published", true)
      .limit(1000);
    if (error || !data) return [];
    return data
      .filter((row) => typeof row.store_slug === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(row.store_slug))
      .map((row) => ({
        url: siteUrl + "/store/" + row.store_slug,
        lastModified: row.updated_at ? new Date(row.updated_at as string) : undefined,
        changeFrequency: "weekly" as const,
        priority: 0.6,
      }));
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  return [
    { url: siteUrl + "/", lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: siteUrl + "/signup", lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: siteUrl + "/login", lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    ...(await publishedStorefronts()),
  ];
}
