export const FEEDBACK_CATEGORIES = ["idea", "bug", "question", "other"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_STATUSES = ["new", "reviewing", "planned", "resolved"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export type CleanFeedback = {
  category: FeedbackCategory;
  rating: number | null;
  message: string;
  display_name: string | null;
  contact_email: string | null;
  page_path: string;
  locale: "en" | "lg" | "sw";
};

export type FeedbackParseResult =
  | { ok: true; spam: true }
  | { ok: true; spam: false; data: CleanFeedback }
  | { ok: false; error: string };

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function parsePublicFeedback(value: unknown): FeedbackParseResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Send valid feedback details." };
  }

  const body = value as Record<string, unknown>;
  // Quietly accept bot submissions that fill this off-screen honeypot field.
  if (cleanText(body.website, 120)) return { ok: true, spam: true };

  const category = cleanText(body.category, 20);
  if (!FEEDBACK_CATEGORIES.includes(category as FeedbackCategory)) {
    return { ok: false, error: "Choose a feedback category." };
  }

  const message = typeof body.message === "string"
    ? body.message
        .replace(/\r\n?/g, "\n")
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
        .trim()
    : "";
  if (message.length < 20 || message.length > 3000) {
    return { ok: false, error: "Write between 20 and 3,000 characters so we can understand your feedback." };
  }

  let rating: number | null = null;
  if (body.rating !== null && body.rating !== undefined && body.rating !== "") {
    rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return { ok: false, error: "Choose a rating from 1 to 5, or leave it blank." };
    }
  }

  const displayName = cleanText(body.display_name, 80) || null;
  const email = cleanText(body.contact_email, 254).toLowerCase() || null;
  if (email && !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) {
    return { ok: false, error: "Enter a valid email address, or leave it blank." };
  }

  const rawPath = cleanText(body.page_path, 300);
  const pagePath = rawPath.startsWith("/") && !rawPath.startsWith("//") &&
    !/[\s<>]/.test(rawPath) && !rawPath.includes("\\")
    ? rawPath
    : "/";
  const locale = body.locale === "lg" || body.locale === "sw" ? body.locale : "en";

  return {
    ok: true,
    spam: false,
    data: {
      category: category as FeedbackCategory,
      rating,
      message,
      display_name: displayName,
      contact_email: email,
      page_path: pagePath,
      locale,
    },
  };
}

export function isFeedbackStatus(value: unknown): value is FeedbackStatus {
  return typeof value === "string" &&
    FEEDBACK_STATUSES.includes(value as FeedbackStatus);
}

export function isFeedbackId(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
