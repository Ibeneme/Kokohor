/** A person's full display name ("First Last"), or `fallback`. */
export function fullName(
  person: { firstName?: string | null; lastName?: string | null } | string | null | undefined,
  fallback = "Someone"
): string {
  if (!person || typeof person === "string") return fallback;
  return [person.firstName, person.lastName].map((p) => (p || "").trim()).filter(Boolean).join(" ") || fallback;
}
