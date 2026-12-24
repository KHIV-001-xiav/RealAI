export function friendlyError(detail: unknown, fallback = "Something went wrong. Please try again."): string {
  const raw = detail instanceof Error
    ? detail.message
    : typeof detail === "string"
      ? detail
      : "";
  const text = raw.toLowerCase();

  if (!text) return fallback;
  if (text.includes("jwt") || text.includes("session") || text.includes("not authenticated")) {
    return "Please sign in again.";
  }
  if (text.includes("network") || text.includes("fetch") || text.includes("offline")) {
    return "The connection is slow or lost. Check your internet and try again.";
  }
  if (text.includes("permission") || text.includes("row-level") || text.includes("42501") || text.includes("not allowed")) {
    return "This account cannot make that change. Ask the business owner for help.";
  }
  if (text.includes("duplicate") || text.includes("23505") || text.includes("already")) {
    return "That record is already saved. Check the list and try a different name or code.";
  }
  if (text.includes("stock")) {
    return "There is not enough stock for that sale. Check My stock and try again.";
  }
  if (text.includes("groq") || text.includes("api key") || text.includes("provider") || text.includes("gateway")) {
    return "XiAV cannot answer right now. Please try again in a little while.";
  }
  if (text.includes("cash_book") || text.includes("does not exist") || text.includes("schema cache")) {
    return "Money records need a small database update. Ask the person who set up XiAV to apply it.";
  }
  return fallback;
}

export function logTechnicalError(scope: string, error: unknown) {
  const name = error instanceof Error ? error.name : "UnknownError";
  console.error("[XiAV " + scope + "]", name);
}
