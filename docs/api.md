# FINDR REST API Reference

Base URL: `/api` (protected routes require `Authorization: Bearer <token>`).

## Authentication
- `POST /api/auth/register` — `{ registrationNumber, fullName, password }`
- `POST /api/auth/verify` — `{ registrationNumber, otp }`
- `POST /api/auth/login` — `{ registrationNumber, password | otp }`
- `POST /api/auth/logout` — Authenticated session sign-out audit
- `POST /api/auth/password-reset` — `{ action: "request" | "confirm", registrationNumber, otp?, newPassword? }`
- `GET /api/auth/me` — Current authenticated profile

## Reports
- `POST /api/reports` — Multipart form-data (`image` optional, max 8MB JPEG/PNG/WEBP/GIF)
- `GET /api/reports` — Filter by `mine=true`, `reportType`, `status`, `includeDemo`
- `GET /api/reports/:id` — Sanitized report + agent activity logs
- `PATCH /api/reports/:id` — Edit report or override AI extracted attributes (`aiAnalysisOverride`)
- `POST /api/reports/:id/retry-ai` — Re-run 6-agent orchestrator
- `DELETE /api/reports/:id` — Creator or Admin deletion

## Matches, Verification & Recovery
- `GET /api/matches` — Ranked candidate matches for current user
- `GET /api/matches/:id` — Detailed signal breakdown, positive/conflicting evidence, session & handover state
- `POST /api/matches/:id/claim` / `POST /api/matches/:id/verification/start` — Start owner verification
- `POST /api/matches/:id/verification/answer` — `{ answer }` (rate-limited, backend hash check)
- `POST /api/matches/:id/handover` — Propose safe campus handover spot & time
- `PATCH /api/handover/:id/status` — `{ action: "CONFIRM_AVAILABILITY" | "ACCEPT_SCHEDULE" | "CONFIRM_HANDOVER" | "CANCEL" }`
- `GET /api/handovers` — Active and completed recoveries

## Notifications & Dashboard
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`
- `GET /api/dashboard/stats`, `GET /api/activities`

## Campus Map & Routing
- `GET /api/campus/info`, `/buildings`, `/places`, `/floors`, `/nodes`, `/edges`, `/geometry`
- `POST /api/campus/route` — `{ originLat, originLng, destinationLat?, destinationLng?, destinationPlaceId?, accessibleOnly?, includeDemoData? }`
- `POST /api/campus/qr-checkin` — `{ token }`

## Administrator
- `POST /api/admin/student-registry/import` — `{ csvText }`
- `GET /api/admin/student-registry`
- `PATCH /api/admin/students/:id/status` — `{ status, reason? }`
- `GET /api/admin/verifications`, `POST /api/admin/verifications/:id/resolve`
- `GET /api/admin/audit-logs`, `GET /api/admin/analytics`, `POST /api/admin/demo/reset`
- `POST /api/admin/campus/buildings`, `/places`, `/geometry`, `/route-editor`, `/verify`, `/floorplans`, `/qr-checkpoints`
