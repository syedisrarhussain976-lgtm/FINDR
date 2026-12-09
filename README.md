# FINDR — The Lost & Found Detective

**Aurora University, Bhongir Campus (Yadadri Bhuvanagiri, Telangana, India)**

> *"Don't make students search for their belongings. Let FINDR investigate for them."*

FINDR is an exclusive, AI-powered university Lost & Found and real-time campus navigation platform built with a 6-agent autonomous investigation workflow, university-registry-backed authentication, scrypt-protected ownership verification, and A* pedestrian/accessible campus routing.

---

## Core Capabilities

1. **University-Exclusive Authentication**:
   - Students register with an official university registration number (e.g. `252U1R1235`), checked via HMAC-SHA256 digest against the administrator-managed `student_registry`.
   - Zero public enumeration leaks; supports OTP verification, admin approval fallback, password reset, rate limiting, and `ACTIVE` / `PENDING_VERIFICATION` / `SUSPENDED` / `REVOKED` enforcement.
2. **Six-Agent Autonomous Investigation Pipeline**:
   - **Vision Agent**: Google Gemini multimodal image understanding (`gemini-4-hydrogen`) + multimodal embeddings (`gemini-embedding-2`), with transparent local pixel fallback when `GEMINI_API_KEY` is unconfigured.
   - **Description Agent**: Semantic embeddings (`gemini-embedding-001`) + synonym-expanded lexical fallback that recognizes `"headphones"` ↔ `"wireless headset"` and `"black"` ↔ `"dark"`.
   - **Context Agent**: Haversine geodesic campus distance and `Asia/Kolkata` timestamp plausibility & contradiction detection.
   - **Matching Agent**: Configurable 35% Visual / 30% Description / 20% Location / 15% Time scoring with dynamic missing-signal weight renormalization and contradiction penalties.
   - **Verification Agent**: Salted scrypt-hashed private ownership questions—never exposed to LLMs, finders, or frontend responses—with attempt limits and admin review escalation.
   - **Recovery Agent**: Notifications, finder availability confirmation, safe handover point proposal, dual-party handover confirmation, and strict state transition validation.
3. **Aurora Bhongir Campus Map & Live GPS Navigation**:
   - React Leaflet + OpenStreetMap + GeoJSON + A* pedestrian and wheelchair-accessible routing.
   - Live `navigator.geolocation.watchPosition()` blue marker, accuracy radius, route deviation detection (>35m triggers recalculation), and indoor QR checkpoint fallback (`QR-DEMO-LIB-01`, `QR-DEMO-CAFE-01`).
   - Strict separation between **Verified Campus Data**, **Pending Survey Data**, and **Demonstration-Only Routing Data**.

---

## Technology Stack

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, React Router, Lucide React, Framer Motion, React Leaflet, Leaflet
- **Backend**: Node.js, Express.js, TypeScript, Zod, Multer, Sharp, Helmet, `@google/genai`
- **Database & Storage**: Supabase PostgreSQL + pgvector + Supabase Auth/Storage (production) & built-in SQLite (`node:sqlite`) + local sanitized uploads (zero-config dev/hackathon mode)

---

## Quick Start (Local Development)

### 1. Environment Setup
Copy `.env.example` to `backend/.env` and configure any optional API keys (`GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, SMTP). Out-of-the-box, `STORAGE_BACKEND=local` runs with zero external credentials required.

### 2. Install & Run Backend
```bash
cd backend
npm install
npm run dev
```
Backend starts at `http://localhost:4000`. On first boot, it initializes the SQLite schema, seeds the official sample Aurora registry, clearly labelled demonstration campus routing graph, and demo lost/found reports.

### 3. Install & Run Frontend
```bash
cd frontend
npm install
npm run dev
```
Frontend starts at `http://localhost:5173`.

### 4. Run Automated Tests
```bash
cd backend
npm test
```

---

## Deployment

- **Frontend (Vercel)**: Deploy `frontend/` with `VITE_API_BASE_URL=https://<your-backend-url>/api`.
- **Backend (Render / Railway)**: Deploy `backend/` with `npm run build` and `npm start`, setting `STORAGE_BACKEND=supabase`, `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and production secrets.
- **Database (Supabase)**: Run `database/migrations/001_initial_schema.sql`, `database/policies/002_rls_policies.sql`, and `database/seed/003_seed_aurora_campus.sql` in the Supabase SQL Editor.

---

## Documentation Index

- [Architecture Guide](docs/architecture.md)
- [Database Schema & RLS](docs/database.md)
- [REST API Reference](docs/api.md)
- [Campus Mapping & Survey Process](docs/campus-mapping.md)
- [Hackathon Demo Guide](docs/demo-guide.md)
