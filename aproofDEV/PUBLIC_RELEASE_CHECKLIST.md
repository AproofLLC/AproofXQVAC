# Public release checklist (AProof × QVAC Demo Harness)

Use this before publishing a **new public repository** or **tagged demo release**. This harness is **not** a full open-source drop of proprietary AProof production systems.

## Authoritative file list

- **What GitHub will publish** is exactly `git ls-files` for the commit you push (plus anything you add in that commit).  
- Root **`PUBLIC_TREE.txt`** is regenerated from `git ls-files` for audits. Do **not** mistake a full-disk `tree /F` for the public tree — it lists gitignored secrets and local DB files present on disk.

## Recommended safest release strategy

1. **Create a new public repo** (or a clean release branch) intended only for the demo.
2. **Copy approved paths only** — prefer a curated `rsync`/manual copy list over `git push` of a dirty private history if the private repo ever held secrets or internal notes.
3. **Do not preserve old git history** in the public artifact if there is **any** doubt about past commits containing `.env`, keys, or internal-only docs. Start from a **squash** or **orphan** commit.
4. **Run a secret scan** — e.g. [GitHub secret scanning](https://docs.github.com/en/code-security/secret-scanning), [gitleaks](https://github.com/gitleaks/gitleaks), or `git grep` for high-entropy strings. Patterns to include:
   - `PRIVATE_KEY`, `MNEMONIC`, `API_KEY`, `SECRET`, `TOKEN`, `BEARER`, `BEGIN RSA`, `BEGIN OPENSSH`
   - `DATABASE_URL`, `JWT`, `AUTH`, `SOLANA_WALLET_SECRET` with non-placeholder values
5. **Run integrity and harness gates** (from repo root):
   - `npm run integrity`
   - `npm run qvac:harness:verify`
   - `npm run harness:repo` (optional; longest; includes full `verify`)
6. **Verify templates only** — repo should ship **`.env.example`** / **`APROOF/.env.example`** / **`frontend/.env.example`** with **no real values**. Include root **`LICENSE`** (e.g. MIT). No committed **`anchor-devnet.json`**, `*.pem`, `*.key`, or `id.json`.
7. **Scrub operational artifacts** — remove or gitignore:
   - `APROOF/data/pglite` (local DB)
   - `LOGS.local.md` (harness append target; gitignored)
   - Internal-only `docs/reports/*` if they reference private programs (replace with public summaries only)
8. **Read `docs/PUBLIC-RELEASE.md`** — confirm positioning and exclusions match your comms.
9. **Publish** — tag a release, link `README.md` quickstart in the submission.

## Post-publish smoke

- `npm install` → `npm run qvac:harness:dev` → open `http://127.0.0.1:5173/app/proofs`
- Run **Clean Proof**, **Failure Proof**, and **Runtime Upgrade** (if enabled in UI)
- Optional devnet: configure `SOLANA_RPC_URL` + wallet per `docs/QVAC-ANCHORING.md`

## What must never appear in the public tree

- Real **private keys**, **mnemonics**, or **RPC API keys**
- **Production** URLs, internal hostnames, or **enterprise** architecture diagrams not approved for public use
- **Mainnet** claims, **audit** claims, or **certification** language not backed by public artifacts
- Pasted **wallet addresses** tied to funded accounts in `LOGS.md` (keep `LOGS.md` as the short template; use local-only `LOGS.local.md` for runs)
