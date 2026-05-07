/** Stable persistence encoding for devnet anchor failures (batch `error_message` + proof read path). */
export function formatAnchorFailureForPersistence(failureStep: string, humanMessage: string): string {
  const step = failureStep.trim();
  const msg = humanMessage.trim();
  return `FAILED_STEP=${step}||${msg}`;
}

export function parseAnchorFailureFromPersistence(raw: string | null | undefined): {
  step: string | null;
  message: string;
} {
  if (!raw || !raw.trim()) return { step: null, message: "" };
  const m = raw.match(/^FAILED_STEP=([^|]+)\|\|\s*(.*)$/s);
  if (m) {
    return { step: m[1]!.trim(), message: m[2]!.trim() };
  }
  return { step: null, message: raw.trim() };
}
