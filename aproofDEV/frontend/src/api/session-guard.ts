/** Aligns with GET /auth/session unauthenticated shape. */
export function isNoSessionBody(data: unknown): data is { authenticated: false } {
  return (
    !!data &&
    typeof data === "object" &&
    "authenticated" in data &&
    (data as { authenticated?: unknown }).authenticated === false
  );
}
