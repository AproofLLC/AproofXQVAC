import { config } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Load `.env` then `.env.local` (override). Never commit `.env.local` — see `.gitignore`.
 */
export function loadAproofEnv(cwd: string = process.cwd()): void {
  config({ path: resolve(cwd, ".env") });
  const local = resolve(cwd, ".env.local");
  const noOverride =
    process.env.APROOF_DOTENV_NO_OVERRIDE === "1" || process.env.APROOF_DOTENV_NO_OVERRIDE === "true";
  if (existsSync(local) && !noOverride) {
    config({ path: local, override: true });
  }
}

loadAproofEnv();
