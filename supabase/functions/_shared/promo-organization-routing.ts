// Promo-only account isolation. The original legacy transport is never re-targeted.
export function promoScopedOrganization(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const c = value as Record<string, unknown>;
  const id = c.verified_organization_id;
  return c.scope === "dec27_promo_review_v1" && c.organization_verified === true &&
    typeof c.organization_verification_ref === "string" && c.organization_verification_ref.trim().length > 0 &&
    typeof id === "string" && /^org-[A-Za-z0-9]+$/.test(id) ? id : null;
}
export function explicitOrganizationHeaders(input: HeadersInit | undefined, id: string): Record<string, string> {
  if (!/^org-[A-Za-z0-9]+$/.test(id)) throw Error("invalid_organization");
  const headers = new Headers(input);
  // All calls must use the configured server-side key, never a caller-supplied key or organization.
  headers.delete("authorization");
  headers.set("OpenAI-Organization", id);
  return Object.fromEntries(headers.entries());
}
