"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setBusy(true);
    setFailed(false);
    const supabase = createClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });

    if (error) {
      setFailed(true);
      setBusy(false);
      return;
    }

    router.replace("/login");
    router.refresh();
  }

  return (
    <button className="signout-button" type="button" onClick={signOut} disabled={busy}>
      {busy ? "Signing out…" : failed ? "Sign-out failed" : "Sign out"}
    </button>
  );
}
