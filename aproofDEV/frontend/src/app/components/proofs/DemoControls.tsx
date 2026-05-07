import { QVAC_DEMO_CARD } from "../../../constants/qvac-demo-ui";
import type { SandboxResetInput } from "../../../hooks/useSandboxReset";
import { Button } from "../ui/button";

export function DemoControls({
  runCleanProof,
  runFailureProof,
  runRuntimeUpgrade,
  runResetDemo,
  busy,
  pendingKey,
}: {
  runCleanProof: () => Promise<unknown> | unknown;
  runFailureProof: () => Promise<unknown> | unknown;
  runRuntimeUpgrade: () => Promise<unknown> | unknown;
  runResetDemo: () => void;
  busy: boolean;
  pendingKey: SandboxResetInput | null | undefined;
}) {
  const resetIdle = "Reset Demo";

  const cleanLabel = (() => {
    if (!busy || !pendingKey) return "Run Clean Proof";
    if (pendingKey.mode === "qvac_sandbox" && pendingKey.demo_action === "clean_proof") return "Running…";
    return "Run Clean Proof";
  })();

  const failureLabel = (() => {
    if (!busy || !pendingKey) return "Run Failure Proof";
    if (pendingKey.mode === "qvac_sandbox" && pendingKey.demo_action === "failure_proof") return "Running…";
    return "Run Failure Proof";
  })();

  const upgradeLabel = (() => {
    if (!busy || !pendingKey) return "Runtime Upgrade";
    if (pendingKey.mode === "qvac_sandbox" && pendingKey.demo_action === "runtime_upgrade") return "Running…";
    return "Runtime Upgrade";
  })();

  const resetLabel = (() => {
    if (!busy || !pendingKey) return resetIdle;
    if (pendingKey.mode === "qvac_sandbox" && pendingKey.demo_action === "prepare_only") {
      return "Resetting…";
    }
    return resetIdle;
  })();

  return (
    <section
      className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-4 border-l-4 border-l-primary/60"
      aria-label="QVAC sandbox demo"
    >
      <div className="space-y-2">
        <h2 className="text-lg font-semibold text-foreground tracking-tight">{QVAC_DEMO_CARD.title}</h2>
        <p className="text-sm text-muted-foreground font-medium">{QVAC_DEMO_CARD.subtitle}</p>
        <p className="text-sm text-muted-foreground leading-relaxed max-w-3xl">{QVAC_DEMO_CARD.description}</p>
        <p className="text-xs text-muted-foreground border-t border-border/60 pt-3 mt-2">{QVAC_DEMO_CARD.statusLine}</p>
        <p className="text-[11px] text-muted-foreground leading-relaxed border-t border-border/60 pt-3 mt-2 max-w-3xl">
          {QVAC_DEMO_CARD.runtimeUpgradeNote}
        </p>
      </div>
      <div className="flex flex-wrap gap-3 items-center">
        <Button type="button" size="sm" disabled={busy} onClick={() => void runCleanProof()}>
          {cleanLabel}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void runFailureProof()}
        >
          {failureLabel}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void runRuntimeUpgrade()}
        >
          {upgradeLabel}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="border-destructive/50 text-destructive hover:bg-destructive/10"
          disabled={busy}
          onClick={() => void runResetDemo()}
        >
          {resetLabel}
        </Button>
      </div>
    </section>
  );
}
