"use client";

import { useMemo, useState } from "react";
import { createClient as createBrowserSupabaseClient } from "@/lib/supabase/client";

export function ProductPhoto({
  path,
  name,
  className,
  loading = "lazy",
}: {
  path: string;
  name: string;
  className: string;
  loading?: "eager" | "lazy";
}) {
  const [failed, setFailed] = useState(false);
  const publicUrl = useMemo(
    () => createBrowserSupabaseClient().storage.from("product-images").getPublicUrl(path).data.publicUrl,
    [path],
  );

  if (failed || !publicUrl) {
    return <span className={`${className} product-photo-unavailable`}>Image unavailable</span>;
  }

  return (
    <a
      className="product-photo-link"
      href={publicUrl}
      target="_blank"
      rel="noreferrer"
      aria-label={`Open the full original photo of ${name}`}
    >
      <img
        className={className}
        src={publicUrl}
        alt={`Real product photo: ${name}`}
        loading={loading}
        decoding="async"
        onError={() => setFailed(true)}
      />
    </a>
  );
}
