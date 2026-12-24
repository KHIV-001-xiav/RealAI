/** Passwords must be preserved exactly as entered. */
export function readPassword(formData: FormData, key = "password"): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}
