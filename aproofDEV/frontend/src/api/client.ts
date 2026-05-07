export interface ViteApiEnv {

  readonly VITE_API_BASE_URL?: string;

}

/**

 * Build the URL `apiFetch` will pass (string-only — never `window.location.origin`).

 * Tests can pass a mock `env` object; production uses `import.meta.env`.

 */

export function resolveRequestUrlWithEnv(path: string, env: ViteApiEnv): string {

  const prefix = (env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");

  const p = path.startsWith("/") ? path : `/${path}`;

  return prefix ? `${prefix}${p}` : p;

}



/**

 * Resolve the URL for `fetch`. When `VITE_API_BASE_URL` is unset, paths stay relative so the

 * browser targets the SPA origin and the Vite dev server proxy forwards to APROOF (see

 * `frontend/vite.config.ts`). Set `VITE_API_BASE_URL` for explicit deployments (e.g. staging URL).

 */

export function resolveRequestUrl(path: string): string {

  return resolveRequestUrlWithEnv(path, import.meta.env);

}



export type ApiErrorDetails = {

  /** Resolved URL shown to the browser (absolute when `window` exists). */

  requestUrl: string;

  requestMethod: string;

  requestBody?: string;

  responseStatus: number;

  responseJson: unknown;

  responseTextSnippet?: string;

  responseHeaders?: Record<string, string>;

};



export class ApiError extends Error {

  constructor(

    public status: number,

    public code: string,

    message: string,

    /** Request path (e.g. `/settings/organization`) for debugging. */

    public readonly requestPath?: string,

    public readonly details?: ApiErrorDetails,

  ) {

    super(message);

    this.name = "ApiError";

  }

}



const defaultHeaders: Record<string, string> = {

  "Content-Type": "application/json",

  /** Internal proof-engine envelope (full product_proof, angles, rollup). */

  "x-proof-view": "internal",

};



function collectDiagnosticHeaders(res: Response): Record<string, string> | undefined {

  const out: Record<string, string> = {};

  const allow = new Set(["content-type", "content-length", "vary"]);

  res.headers.forEach((value, key) => {

    const k = key.toLowerCase();

    if (allow.has(k) || k.startsWith("x-")) out[key] = value;

  });

  return Object.keys(out).length > 0 ? out : undefined;

}



export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {

  const url = resolveRequestUrl(path);

  const method = (init?.method ?? "GET").toUpperCase();

  const res = await fetch(url, {

    ...init,

    credentials: "include",

    headers: {

      ...defaultHeaders,

      ...(init?.headers as Record<string, string> | undefined),

    },

  });

  const text = await res.text();

  let body: unknown = null;

  if (text) {

    try {

      body = JSON.parse(text) as unknown;

    } catch {

      body = text;

    }

  }

  if (!res.ok) {

    const errBody = body as { ok?: boolean; error?: { code?: string; message?: string } } | null;

    const code =

      errBody && typeof errBody === "object" && errBody.error?.code ? errBody.error.code : "HTTP_ERROR";

    let message =

      errBody && typeof errBody === "object" && errBody.error?.message

        ? errBody.error.message

        : typeof body === "string"

          ? body

          : res.statusText;

    if (res.status >= 500) {

      message = `${message} (HTTP ${res.status} ${path})`;

    }

    const resolvedForLog =

      typeof window !== "undefined" && typeof window.location?.origin === "string"

        ? new URL(url, window.location.origin).href

        : url;

    const details: ApiErrorDetails = {

      requestUrl: resolvedForLog,

      requestMethod: method,

      requestBody: typeof init?.body === "string" ? init.body : undefined,

      responseStatus: res.status,

      responseJson: typeof body === "object" && body !== null ? body : null,

      responseTextSnippet:

        typeof body === "string"

          ? body.length > 4000

            ? `${body.slice(0, 4000)}…`

            : body

          : text.length > 4000

            ? `${text.slice(0, 4000)}…`

            : undefined,

      responseHeaders: collectDiagnosticHeaders(res),

    };

    if (import.meta.env.DEV) {

      console.error("[apiFetch] request failed", {

        path,

        ...details,

      });

    }

    throw new ApiError(res.status, code, message, path, details);

  }

  return body as T;

}

