import type { QueryClient } from "@tanstack/react-query";
import { apiFetch, ApiError } from "../api/client";
import type { Session } from "../api/types";
import { DEMO_ENTRY_TEMPLATE } from "../constants/demo-curated";
import { isNoSessionBody } from "../api/session-guard";
import type { SandboxSessionInput } from "../hooks/useSandboxSession";

/**
 * Ensures a cookie session exists for QVAC sandbox reset flows.
 * Creates POST /sandbox/session (QVAC template) when unauthenticated or non-testnet.
 */
export async function ensureQvacSandboxSession(
  qc: QueryClient,
  createSandbox: (input: SandboxSessionInput) => Promise<unknown>,
): Promise<void> {
  let session: Session | null = null;
  try {
    const data = await apiFetch<Session | { authenticated: false }>("/auth/session");
    if (!isNoSessionBody(data)) session = data as Session;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      session = null;
    } else {
      throw e;
    }
  }
  if (session?.environment_mode === "testnet") return;

  await createSandbox({
    organization_name: "AProof demo",
    template: DEMO_ENTRY_TEMPLATE,
  });
  await qc.invalidateQueries({ queryKey: ["subjects"] });
}
