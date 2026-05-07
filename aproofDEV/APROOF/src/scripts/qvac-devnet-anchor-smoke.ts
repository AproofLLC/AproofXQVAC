/**
 * End-to-end smoke: devnet-ready → QVAC session → clean_proof → assert on-chain anchor metadata.
 * Requires env for solana_devnet effective mode (see `assessQvacDevnetReadiness`).
 */
import { assessQvacDevnetReadiness } from "../qvac/qvac-devnet-readiness.js";
import { openPgliteMemory } from "../db/pglite.js";
import { buildServer } from "../http/server.js";
import { QVAC_SANDBOX_TEMPLATE } from "../http/sandbox-scenario-runner.js";

async function main(): Promise<void> {
  process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO = process.env.APROOF_REQUIRE_DEVNET_FOR_DEMO ?? "0";

  const ready = await assessQvacDevnetReadiness({ submitProbeMemo: false });
  for (const line of ready.lines) {
    if (!line.startsWith("READY_FOR_DEVNET_ANCHOR=")) console.log(line);
  }
  console.log(`EFFECTIVE_QVAC_ANCHOR_MODE=${ready.EFFECTIVE_QVAC_ANCHOR_MODE}`);
  if (!ready.READY_FOR_DEVNET_ANCHOR) {
    if (ready.FAILED_STEP) console.log(`FAILED_STEP=${ready.FAILED_STEP}`);
    if (ready.ERROR) console.log(`ERROR=${ready.ERROR}`);
    console.log("READY_FOR_DEVNET_ANCHOR=false");
    console.log("anchor_smoke: aborted (devnet not ready)");
    process.exit(1);
  }
  console.log("READY_FOR_DEVNET_ANCHOR=true");

  const { client, db } = await openPgliteMemory();
  try {
    const app = buildServer(db);
    const session = await app.inject({
      method: "POST",
      url: "/sandbox/session",
      payload: { template: QVAC_SANDBOX_TEMPLATE },
    });
    if (session.statusCode !== 201) {
      console.log(`FAILED_STEP=SANDBOX_SESSION`);
      console.log(`ERROR=HTTP ${session.statusCode} ${session.payload}`);
      process.exit(1);
    }
    const setCookie = session.headers["set-cookie"];
    const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    const sessionCookie = cookieStr!.split(";")[0]!;

    const clean = await app.inject({
      method: "POST",
      url: "/sandbox/reset",
      headers: { cookie: sessionCookie, "content-type": "application/json" },
      payload: { template: QVAC_SANDBOX_TEMPLATE, demo_action: "clean_proof" },
    });
    if (clean.statusCode !== 200) {
      console.log(`FAILED_STEP=CLEAN_PROOF`);
      console.log(`ERROR=HTTP ${clean.statusCode} ${clean.payload}`);
      process.exit(1);
    }
    const cleanBody = JSON.parse(clean.payload) as { qvac_demo_primary_proof_id?: string };
    const proofId = cleanBody.qvac_demo_primary_proof_id;
    if (!proofId) {
      console.log(`FAILED_STEP=PROOF_ID`);
      console.log(`ERROR=missing qvac_demo_primary_proof_id`);
      process.exit(1);
    }

    const proofRes = await app.inject({
      method: "GET",
      url: `/proofs/${proofId}`,
      headers: { cookie: sessionCookie },
    });
    if (proofRes.statusCode !== 200) {
      console.log(`FAILED_STEP=GET_PROOF`);
      console.log(`ERROR=HTTP ${proofRes.statusCode}`);
      process.exit(1);
    }
    const proofJson = JSON.parse(proofRes.payload) as {
      product_proof?: {
        anchor_mode?: string | null;
        anchor_chain?: string | null;
        anchor_tx_hash?: string | null;
        anchor_explorer_url?: string | null;
        proof_status?: string | null;
        anchor_status?: string | null;
        anchor_error_message?: string | null;
        solana_sandbox?: unknown;
      };
    };
    const pp = proofJson.product_proof;
    if (!pp) {
      console.log(`FAILED_STEP=PRODUCT_PROOF`);
      console.log(`ERROR=missing product_proof`);
      process.exit(1);
    }

    const verRes = await app.inject({
      method: "GET",
      url: `/proofs/${proofId}/verification`,
      headers: { cookie: sessionCookie },
    });
    if (verRes.statusCode !== 200) {
      console.log(`FAILED_STEP=GET_VERIFICATION`);
      console.log(`ERROR=HTTP ${verRes.statusCode}`);
      process.exit(1);
    }
    const verJson = JSON.parse(verRes.payload) as { verification_status?: string };

    const failures: string[] = [];
    if (pp.anchor_mode !== "solana-devnet") failures.push(`anchor_mode=${pp.anchor_mode} expected solana-devnet`);
    if (pp.anchor_chain !== "solana-devnet") failures.push(`anchor_chain=${pp.anchor_chain} expected solana-devnet`);
    const hasTx = Boolean(pp.anchor_tx_hash?.trim());
    const failedAnchor = pp.anchor_status === "anchor_failed";
    if (!hasTx && !failedAnchor) {
      failures.push("expected anchor_tx_hash or anchor_status=anchor_failed");
    }
    if (failedAnchor && !String(pp.anchor_error_message ?? "").trim()) {
      failures.push("anchor_failed missing anchor_error_message");
    }
    const sim = pp.solana_sandbox as { simulated_signature?: string } | null;
    if (sim?.simulated_signature?.startsWith?.("ssim1_")) {
      failures.push("unexpected solana_sandbox simulated signature in devnet mode");
    }
    if (failedAnchor && verJson.verification_status !== "local_valid") {
      failures.push(`verification_status=${verJson.verification_status} expected local_valid (anchor failed)`);
    }
    if (!failedAnchor && hasTx && verJson.verification_status !== "valid") {
      failures.push(`verification_status=${verJson.verification_status} expected valid`);
    }
    if (failures.length) {
      console.log(`FAILED_STEP=ANCHOR_ASSERT`);
      console.log(`ERROR=${failures.join("; ")}`);
      process.exit(1);
    }

    if (hasTx) {
      console.log(`anchor_smoke_ok tx=${pp.anchor_tx_hash!.slice(0, 12)}… explorer=${pp.anchor_explorer_url}`);
    } else {
      console.log(`anchor_smoke_ok anchor_failed=${pp.anchor_error_message}`);
    }
    await app.close();
  } finally {
    await client.close();
  }
}

main().catch((e) => {
  console.error(e);
  console.log(`FAILED_STEP=SCRIPT_EXCEPTION`);
  console.log(`ERROR=${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
