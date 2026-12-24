export function digitsOnlyPhone(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

export function ugandaWhatsAppNumber(value: string | null | undefined): string | null {
  let digits = digitsOnlyPhone(value);
  if (!digits) return null;
  if (digits.startsWith("0") && digits.length === 10) digits = "256" + digits.slice(1);
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

export function whatsappClickToChat(phone: string | null | undefined, message: string): string | null {
  const number = ugandaWhatsAppNumber(phone);
  if (!number) return null;
  return "https://wa.me/" + number + "?text=" + encodeURIComponent(message);
}

export function siteOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://xiav.business").replace(/\/$/, "");
}
