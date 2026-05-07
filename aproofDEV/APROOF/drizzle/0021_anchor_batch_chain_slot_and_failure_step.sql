ALTER TABLE "anchor_batches" ADD COLUMN IF NOT EXISTS "on_chain_slot" text;
--> statement-breakpoint
ALTER TABLE "anchor_batches" ADD COLUMN IF NOT EXISTS "rpc_failure_step" text;
