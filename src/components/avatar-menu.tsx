"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { signOutAction } from "@/app/auth/actions";
import { PersonAvatar } from "@/components/person-avatar";

const MOBILE_QUERY = "(max-width: 640px)";

export function AvatarMenu({
  firstName,
  avatarUrl,
  showName = false,
  accountMenuLabel,
  profileLabel,
  signOutLabel,
  closeLabel,
  title,
}: {
  firstName: string;
  avatarUrl?: string | null;
  showName?: boolean;
  accountMenuLabel: string;
  profileLabel: string;
  signOutLabel: string;
  closeLabel: string;
  title: string;
}) {
  const menuId = useId();
  const titleId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [menuStyle, setMenuStyle] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    setMounted(true);
    const media = window.matchMedia(MOBILE_QUERY);
    const sync = () => setMobile(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useLayoutEffect(() => {
    if (!open || mobile) {
      setMenuStyle(null);
      return;
    }
    function place() {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const width = 196;
      const left = Math.min(Math.max(12, rect.right - width), window.innerWidth - width - 12);
      const below = rect.bottom + 8;
      const estimatedHeight = 120;
      const top = below + estimatedHeight > window.innerHeight - 12
        ? Math.max(12, rect.top - estimatedHeight - 8)
        : below;
      setMenuStyle({ top, left });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, mobile]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onPointer(event: MouseEvent) {
      if (mobile) return;
      const target = event.target as Node | null;
      if (buttonRef.current?.contains(target)) return;
      const menu = document.getElementById(menuId);
      if (menu?.contains(target)) return;
      setOpen(false);
    }
    const previousOverflow = document.body.style.overflow;
    if (mobile) document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointer);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [open, mobile, menuId]);

  const actions = (
    <form action={signOutAction} className="avatar-menu-actions">
      <Link className="avatar-menu-row" href="/dashboard/settings" onClick={() => setOpen(false)}>
        {profileLabel}
      </Link>
      <button className="avatar-menu-row" type="submit">
        {signOutLabel}
      </button>
    </form>
  );

  const overlay = open && mounted && typeof document !== "undefined"
    ? createPortal(
        mobile ? (
          <div className="language-sheet-root">
            <button
              className="language-sheet-backdrop"
              type="button"
              aria-label={closeLabel}
              onClick={() => setOpen(false)}
            />
            <div
              className="language-sheet"
              id={menuId}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
            >
              <div className="language-sheet-handle" aria-hidden="true" />
              <h2 id={titleId}>{title}</h2>
              {actions}
            </div>
          </div>
        ) : (
          <div
            className="avatar-menu-portal"
            id={menuId}
            role="menu"
            aria-label={accountMenuLabel}
            style={menuStyle ? { top: menuStyle.top, left: menuStyle.left } : { visibility: "hidden" }}
          >
            {actions}
          </div>
        ),
        document.body,
      )
    : null;

  return (
    <div className="avatar-menu">
      <button
        ref={buttonRef}
        className="avatar-menu-button"
        type="button"
        aria-label={accountMenuLabel}
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup={mobile ? "dialog" : "menu"}
        onClick={() => setOpen((value) => !value)}
      >
        <PersonAvatar name={firstName} photoUrl={avatarUrl} />
        {showName ? <span>{firstName}</span> : null}
      </button>
      {overlay}
    </div>
  );
}
