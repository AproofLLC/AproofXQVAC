import type { Plugin } from "vite";

export const FRONTEND_DEV_PORT = 5173;
export const FRONTEND_PREVIEW_PORT = 4173;

const FALLBACK_API = "http://127.0.0.1:3000";

function parsedPort(url: string): string {
  const u = new URL(url);
  return u.port || (u.protocol === "https:" ? "443" : "80");
}

export function isUrlOnFrontendDevServerPort(targetUrl: string): boolean {
  try {
    const p = parsedPort(targetUrl);
    return p === "5173" || p === "4173";
  } catch {
    return false;
  }
}

/**
 * Resolves where the dev/preview server proxies `/sandbox`, `/health`, etc.
 * Kept in a separate module so Vitest can assert we never default to the SPA port.
 */
export function resolveLocalApiProxyTarget(): string {
  const strict = process.env.VITE_STRICT_API_PROXY === "1";
  const explicit = process.env.VITE_API_PROXY_TARGET?.trim();
  if (explicit) {
    try {
      if (isUrlOnFrontendDevServerPort(explicit)) {
        if (strict) {
          throw new Error(
            `[vite] VITE_API_PROXY_TARGET=${explicit} points at the Vite dev/preview port. ` +
              "Set it to your APROOF HTTP URL (e.g. http://127.0.0.1:3000).",
          );
        }
        console.warn(
          `[aproof-vite] VITE_API_PROXY_TARGET=${explicit} points at the SPA port; ` +
            `falling back to API proxy → ${FALLBACK_API}`,
        );
        return FALLBACK_API;
      }
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("[vite]")) throw e;
      throw new Error(`[vite] VITE_API_PROXY_TARGET is not a valid URL: ${explicit}`);
    }
    return explicit;
  }

  const raw = process.env.APROOF_PORT ?? "3000";
  const n = Number(String(raw).trim());
  let port = Number.isInteger(n) && n >= 1 && n <= 65535 ? n : 3000;
  if (strict && (port === FRONTEND_DEV_PORT || port === FRONTEND_PREVIEW_PORT)) {
    throw new Error(
      `[vite] APROOF_PORT=${port} matches the Vite dev/preview port. Set APROOF_PORT or VITE_API_PROXY_TARGET to the APROOF HTTP port.`,
    );
  }
  if (port === FRONTEND_DEV_PORT || port === FRONTEND_PREVIEW_PORT) {
    console.warn(
      `[aproof-vite] APROOF_PORT=${port} matches the frontend dev/preview port; using ${FALLBACK_API} for the API proxy. ` +
        `Set APROOF_PORT (or VITE_API_PROXY_TARGET) to your APROOF HTTP port.`,
    );
    port = 3000;
  }
  return `http://127.0.0.1:${port}`;
}

/** @deprecated use isUrlOnFrontendDevServerPort + resolveLocalApiProxyTarget behavior */
export function assertApiProxyTargetIsNotFrontendDevServer(targetUrl: string): void {
  if (isUrlOnFrontendDevServerPort(targetUrl)) {
    throw new Error(
      `[vite] API proxy target ${targetUrl} is the Vite dev/preview port (5173/4173). ` +
        "Set VITE_API_PROXY_TARGET or APROOF_PORT to the APROOF backend (e.g. http://127.0.0.1:3000).",
    );
  }
}

export function aproofApiProxyStartupLogPlugin(resolvedTarget: string): Plugin {
  return {
    name: "aproof-api-proxy-startup-log",
    configureServer() {
      console.info(`[aproof-vite] API proxy → ${resolvedTarget}`);
    },
    configurePreviewServer() {
      console.info(`[aproof-vite] API proxy (preview) → ${resolvedTarget}`);
    },
  };
}
