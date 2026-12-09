# FINDR Database Architecture

Migrations live in `database/migrations/001_initial_schema.sql` and Row Level Security policies live in `database/policies/002_rls_policies.sql`.

## Core Tables

| Table | Purpose | Key Security / Integrity Rules |
|---|---|---|
| `campuses` | Multi-campus configuration | Seeded with `AURORA_BHONGIR` (`Asia/Kolkata`, configurable regex) |
| `student_registry` | Official university eligibility list | Stores `registration_number_digest` (HMAC-SHA256) + masked ID; RLS admin-only |
| `profiles` | Authenticated users | Linked 1:1 to `student_registry`; enforces `account_status` (`ACTIVE`, `PENDING_VERIFICATION`, `SUSPENDED`, `REVOKED`) |
| `auth_otps` | Registration / login / reset codes | Salted HMAC hash; max 5 attempts; RLS denies all client access |
| `item_reports` | Lost & found submissions | Stores image path, `ai_analysis` JSON, embeddings (`VECTOR(768)` in pgvector), `is_demo` flag |
| `report_private_secrets` | Private ownership Q&A | Separated from `item_reports`; stores scrypt hash + salt; never readable via client RLS |
| `matches` | Ranked LOST ↔ FOUND pairs | `UNIQUE(lost_report_id, found_report_id)`, `CHECK(lost_report_id <> found_report_id)` |
| `verification_sessions` | Ownership claim attempts | Tracks `attempt_count`, cooldown timestamp, and `ADMIN_REVIEW` escalation |
| `notifications` | In-app & email alerts | Scoped strictly to `user_id` |
| `handover_requests` | Post-verification handover state | Dual confirmation (`owner_confirmed_handover`, `finder_confirmed_handover`) |
| `campus_buildings`, `campus_places`, `campus_nodes`, `campus_edges`, `campus_floors`, `campus_qr_checkpoints` | Campus geospatial & routing graph | Every map object tracks `data_source`, `verification_status` (`verified`, `pending`, `demonstration_only`) |
| `agent_activity_logs` & `security_audit_logs` | Observability & security forensics | Tracks AI execution latency/errors and auth/admin actions |
