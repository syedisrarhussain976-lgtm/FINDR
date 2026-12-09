# FINDR Hackathon Demonstration Guide

## 1. Pre-Seeded Sample Accounts

| Role | Registration Number | Password | Notes |
|---|---|---|---|
| Lost Item Owner | `252U1R1235` | `AuroraStudent@2026` | Syed Israr Huusain — owns `[DEMO]` Black Leather Wallet lost report |
| Found Item Reporter | `252U1R1248` | `AuroraStudent@2026` | Priya Reddy — submitted `[DEMO]` Dark Bi-Fold Wallet found report |
| Campus Administrator | `252U1R0001` | `AuroraAdmin@2026` | Dr. Kavitha Rao — full registry, map editor & verification review access |
| Unclaimed Eligible Student | `252U1R1300` | *(Register via UI)* | Rohan Verma — tests Registration + 6-digit OTP verification |
| Admin-Pending Eligible Student | `252U1R1301` | *(Register via UI)* | Sneha Nair — no email/mobile, tests Admin Approval flow |

## 2. End-to-End 5-Minute Live Judge Walkthrough

1. **University-Exclusive Auth**:
   - Visit `/register`, attempt an unregistered ID (`999Z9Z9999`) -> safely rejected without enumeration.
   - Sign in on `/login` using the **Lost Owner** demo button (`252U1R1235`).
2. **Dashboard & Multi-Agent Match**:
   - Inspect real database counts, Aurora Verified badge, and recommended match `Black Leather Wallet [DEMO] ↔ Dark Bi-Fold Purse / Wallet [DEMO]`.
   - Open the Match Detail page to inspect the 4-signal breakdown (Visual 35%, Description 30%, Location 20%, Time 15%), supporting evidence, and agent execution trace.
3. **Private Ownership Verification**:
   - Click **Claim & Verify Ownership** -> answer the private prompt (`What transit card is tucked inside the inner flap?`) with `metro card`.
   - Backend validates the salted scrypt hash and unlocks handover coordination.
4. **Recovery & Campus A* Navigation**:
   - Open **Recovery Tracker** -> propose `Central Library (Demo)` as handover spot -> click **Navigate Here**.
   - On `/campus-map`, test **Find Route**, toggle **Accessible Step-Free Route Only**, test **QR Checkpoint** (`QR-DEMO-LIB-01`), and inspect turn-by-turn directions.
   - Switch to **Finder Student** (`252U1R1248`) to confirm availability and complete dual-party handover (`RECOVERED`).
5. **Admin Reset**:
   - Sign in as **Campus Admin** (`252U1R0001`) -> `/admin` -> click **Reset Demo Data** anytime to restore a clean demo state.
