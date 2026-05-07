import { assessQvacDevnetReadiness } from "../qvac/qvac-devnet-readiness.js";

const submitProbeMemo = process.env.QVAC_DEVNET_READY_SUBMIT_MEMO === "1";

async function main(): Promise<void> {
  const r = await assessQvacDevnetReadiness({ submitProbeMemo });
  for (const line of r.lines) {
    if (!line.startsWith("READY_FOR_DEVNET_ANCHOR=")) {
      console.log(line);
    }
  }
  console.log(`EFFECTIVE_QVAC_ANCHOR_MODE=${r.EFFECTIVE_QVAC_ANCHOR_MODE}`);
  if (!r.READY_FOR_DEVNET_ANCHOR) {
    if (r.FAILED_STEP) console.log(`FAILED_STEP=${r.FAILED_STEP}`);
    if (r.ERROR) console.log(`ERROR=${r.ERROR}`);
  }
  console.log(`READY_FOR_DEVNET_ANCHOR=${r.READY_FOR_DEVNET_ANCHOR}`);

  const exitNonZero =
    !r.READY_FOR_DEVNET_ANCHOR && r.EFFECTIVE_QVAC_ANCHOR_MODE === "solana_devnet";
  process.exit(exitNonZero ? 1 : 0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  console.log("FAILED_STEP=SCRIPT_EXCEPTION");
  console.log(`ERROR=${e instanceof Error ? e.message : String(e)}`);
  console.log("READY_FOR_DEVNET_ANCHOR=false");
  process.exit(1);
});
