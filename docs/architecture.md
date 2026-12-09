# FINDR System Architecture

## 1. High-Level Overview

FINDR follows a strict separation between **AI Intelligence**, **Deterministic Scoring & Security**, and **Geospatial Routing**:

```
React + Leaflet Frontend (Vite)
        │  HTTPS / Bearer JWT
        ▼
Express + TypeScript REST API (Zod Validated)
        ├── Auth & Registry Service (HMAC-SHA256 + scrypt + OTP)
        ├── Central Orchestrator (Idempotent Investigation Runner)
        │     ├── 1. Vision Agent (Gemini 4 Hydrogen + Multimodal Embeddings / Pixel Fallback)
        │     ├── 2. Description Agent (Gemini Embedding 001 / Synonym Lexical Fallback)
        │     ├── 3. Context Agent (Haversine Geodesic + Asia/Kolkata Temporal Analysis)
        │     ├── 4. Matching Agent (35/30/20/15 Weighted Scoring + Contradiction Penalties)
        │     ├── 5. Verification Agent (Backend-only Salted Scrypt Answer Comparison)
        │     └── 6. Recovery Agent (State Machine + Notifications + Handover Tracking)
        └── Campus A* Routing Service (Verified vs Demonstration-Only Graph Isolation)
```

## 2. Central Orchestrator & Idempotency

Whenever a student submits or updates a report:
1. Input is validated with Zod; uploaded photos are stripped of EXIF/GPS metadata and resized with `sharp`.
2. `runAutonomousInvestigation(reportId)` runs Vision Agent and Description Agent (caching results to avoid redundant AI calls unless forced via retry).
3. Only **opposite-type** active reports (`LOST` vs `FOUND`, same `is_demo` isolation, different user) are fetched.
4. Context Agent and Matching Agent score each pair, generating structured `MatchEvidenceExplanation` JSON.
5. Results are upserted idempotently via `UNIQUE(lost_report_id, found_report_id)`.
6. Every step logs timing and status (`STARTED`, `SUCCEEDED`, `FALLBACK`, `FAILED`, `SKIPPED`) to `agent_activity_logs`.

## 3. Security Boundaries

- **LLM Isolation**: Private verification questions/answers and registration numbers are **never** sent to Gemini or returned to unauthorized users.
- **No Fake Success**: If `GEMINI_API_KEY` is missing or fails, `ai_status` transparently records `FALLBACK` or `FAILED` and surfaces a Retry AI action.
- **Map Data Honesty**: Verified routing fails closed unless verified survey data exists or the user explicitly enables the Demonstration Routing Layer.
