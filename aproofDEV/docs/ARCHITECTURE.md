# Public architecture (AProof × QVAC Demo Harness)

High-level, **public-safe** view suitable for READMEs and hackathon submissions. **No** proprietary orchestration, internal microservice topology, or enterprise-only components are described here.

## Flow

```mermaid
flowchart LR
  subgraph client [Browser]
    UI[Vite + React UI]
  end
  subgraph demo [Demo stack]
    API[Fastify API]
    VFY[Deterministic verification pipeline]
    COORD[Anchor coordinator]
  end
  subgraph chain [Optional]
    SOL[Solana devnet]
  end
  UI -->|HTTP via proxy| API
  API --> VFY
  VFY --> COORD
  COORD -->|memo tx when configured| SOL
```

## Responsibilities

| Layer | Public responsibility |
|-------|------------------------|
| **UI** | QVAC demo shell, scenario controls, proof / lineage / anchor readouts. |
| **API** | Auth/session for demo, sandbox template orchestration, proof read APIs, QVAC status. |
| **Verification pipeline** | Canonical ingest → **product proof** artifacts with **seven angles** and digests (harness implementation). |
| **Anchor coordinator** | Optional **sandbox** simulation or **Solana devnet** submission; persistence of batch metadata. |

## What is intentionally not shown

- Production multi-tenant control planes  
- Private policy DSLs or proprietary scoring graphs  
- Internal data lakes, ETL, or enterprise IAM integrations  
- Non-public deployment regions or vendor-specific runbooks  

For boundary language, see **`PUBLIC-RELEASE.md`**.
