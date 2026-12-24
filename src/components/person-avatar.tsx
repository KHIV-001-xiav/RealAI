export function PersonAvatar({
  name,
  photoUrl,
  className = "account-avatar",
}: {
  name: string;
  photoUrl?: string | null;
  className?: string;
}) {
  const letter = (name.trim().slice(0, 1) || "?").toUpperCase();
  if (photoUrl) {
    return (
      <span className={className + " has-photo"}>
        <img src={photoUrl} alt="" />
      </span>
    );
  }
  return <span className={className}>{letter}</span>;
}

export function ShopMark({
  name,
  logoUrl,
  className = "shop-mark",
}: {
  name: string;
  logoUrl?: string | null;
  className?: string;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "S";
  if (logoUrl) {
    return (
      <span className={className + " has-photo"}>
        <img src={logoUrl} alt="" />
      </span>
    );
  }
  return <span className={className}>{initials}</span>;
}
