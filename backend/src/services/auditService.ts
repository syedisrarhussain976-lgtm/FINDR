import { getDb } from "../db/database.js";
import { generateUuid } from "../utils/crypto.js";

export function logSecurityAudit(params: {
  actorUserId?: string | null;
  eventType: string;
  targetType?: string;
  targetId?: string;
  ipAddress?: string;
  metadata?: Record<string, unknown>;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO security_audit_logs (id, actor_user_id, event_type, target_type, target_id, ip_address, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    generateUuid(),
    params.actorUserId ?? null,
    params.eventType,
    params.targetType ?? null,
    params.targetId ?? null,
    params.ipAddress ?? null,
    params.metadata ? JSON.stringify(params.metadata) : null
  );
}

export function logAgentActivity(params: {
  matchId?: string | null;
  reportId?: string | null;
  agentName: string;
  action: string;
  result?: Record<string, unknown> | null;
  executionStatus: "STARTED" | "SUCCEEDED" | "FALLBACK" | "FAILED" | "SKIPPED";
  durationMs?: number;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO agent_activity_logs (id, match_id, report_id, agent_name, action, result, execution_status, duration_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    generateUuid(),
    params.matchId ?? null,
    params.reportId ?? null,
    params.agentName,
    params.action,
    params.result ? JSON.stringify(params.result) : null,
    params.executionStatus,
    params.durationMs ?? null
  );
}
