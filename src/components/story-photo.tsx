"use client";

import { useMemo, useState } from "react";
import { createClient as createBrowserSupabaseClient } from "@/lib/supabase/client";

export function StoryPhoto({ path, name }: { path: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const publicUrl = useMemo(
    () => createBrowserSupabaseClient().storage.from("product-images").getPublicUrl(path).data.publicUrl,
    [path],
  );

  if (failed || !publicUrl) return null;

  return (
    <img
      className="story-photo"
      src={publicUrl}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
