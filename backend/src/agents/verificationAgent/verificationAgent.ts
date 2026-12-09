import { env } from "../../config/env.js";
import { getDb } from "../../db/database.js";
import { generateUuid, verifyPrivateAnswer } from "../../utils/crypto.js";
import { logAgentActivity, logSecurityAudit } from "../../services/auditService.js";
import { createNotification } from "../../services/notificationService.js";

/**
 * Agent 5 — Verification Agent
 * IMPORTANT SECURITY RULE:
 * Private answers and hashes NEVER leave the backend and are NEVER sent to Gemini/LLMs.
 */
export async function startVerificationSession(params: {
  matchId: string;
  requestingUserId: string;
  ipAddress?: string;
}) {
  const started = Date.now();
  const db = getDb();

  const match = db
    .prepare(
      `SELECT m.id, m.lost_report_id, m.found_report_id, m.match_status,
              lr.user_id AS lost_owner_id, fr.user_id AS finder_id
       FROM matches m
       JOIN item_reports lr ON lr.id = m.lost_report_id
       JOIN item_reports fr ON fr.id = m.found_report_id
       WHERE m.id = ?`
    )
    .get(params.matchId) as
    | {
        id: string;
        lost_report_id: string;
        found_report_id: string;
        match_status: string;
        lost_owner_id: string;
        finder_id: string;
      }
    | undefined;

  if (!match) {
    return { ok: false as const, statusCode: 404, message: "Match record not found." };
  }

  // Only the owner of the lost report can claim & verify ownership
  if (match.lost_owner_id !== params.requestingUserId) {
    logSecurityAudit({
      actorUserId: params.requestingUserId,
      eventType: "UNAUTHORIZED_VERIFICATION_START_ATTEMPT",
      targetType: "match",
      targetId: params.matchId,
      ipAddress: params.ipAddress,
    });
    return {
      ok: false as const,
      statusCode: 403,
      message: "Only the lost-item owner may initiate ownership verification for this match.",
    };
  }

  const secret = db
    .prepare(`SELECT private_question FROM report_private_secrets WHERE report_id = ?`)
    .get(match.lost_report_id) as { private_question: string } | undefined;

  if (!secret) {
    return {
      ok: false as const,
      statusCode: 400,
      message: "No private verification question was attached to this lost report; escalate to admin review.",
    };
  }

  // Check if an active session already exists
  const existing = db
    .prepare(
      `SELECT id, prompt_question, status, attempt_count, max_attempts, cooldown_until
       FROM verification_sessions
       WHERE match_id = ? AND owner_id = ?
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(match.id, params.requestingUserId) as
    | {
        id: string;
        prompt_question: string;
        status: string;
        attempt_count: number;
        max_attempts: number;
        cooldown_until: string | null;
      }
    | undefined;

  if (existing && ["PENDING", "PASSED", "FAILED_COOLDOWN", "ADMIN_REVIEW"].includes(existing.status)) {
    return {
      ok: true as const,
      session: {
        id: existing.id,
        matchId: match.id,
        promptQuestion: existing.prompt_question,
        status: existing.status,
        attemptCount: existing.attempt_count,
        maxAttempts: existing.max_attempts,
        cooldownUntil: existing.cooldown_until,
      },
    };
  }

  const sessionId = generateUuid();
  db.prepare(
    `INSERT INTO verification_sessions (id, match_id, owner_id, prompt_question, status, attempt_count, max_attempts)
     VALUES (?, ?, ?, ?, 'PENDING', 0, ?)`
  ).run(sessionId, match.id, params.requestingUserId, secret.private_question, env.VERIFICATION_MAX_ATTEMPTS);

  db.prepare(`UPDATE matches SET match_status = 'VERIFICATION_PENDING', updated_at = datetime('now') WHERE id = ?`).run(
    match.id
  );
  db.prepare(`UPDATE item_reports SET status = 'VERIFICATION_PENDING', updated_at = datetime('now') WHERE id = ?`).run(
    match.lost_report_id
  );

  await createNotification({
    userId: params.requestingUserId,
    type: "VERIFICATION_REQUESTED",
    title: "Ownership Verification Started",
    message: "Please answer your private ownership question in the Verification Centre to unlock handover.",
    relatedMatchId: match.id,
    actionUrl: `/verification/${match.id}`,
  });

  logAgentActivity({
    matchId: match.id,
    reportId: match.lost_report_id,
    agentName: "VERIFICATION_AGENT",
    action: "START_VERIFICATION_SESSION",
    executionStatus: "SUCCEEDED",
    result: { sessionId },
    durationMs: Date.now() - started,
  });

  return {
    ok: true as const,
    session: {
      id: sessionId,
      matchId: match.id,
      promptQuestion: secret.private_question,
      status: "PENDING",
      attemptCount: 0,
      maxAttempts: env.VERIFICATION_MAX_ATTEMPTS,
      cooldownUntil: null,
    },
  };
}

export async function submitVerificationAnswer(params: {
  matchId: string;
  requestingUserId: string;
  answer: string;
  ipAddress?: string;
}) {
  const started = Date.now();
  const db = getDb();

  const session = db
    .prepare(
      `SELECT vs.id, vs.match_id, vs.owner_id, vs.status, vs.attempt_count, vs.max_attempts, vs.cooldown_until,
              m.lost_report_id, m.found_report_id, fr.user_id AS finder_id
       FROM verification_sessions vs
       JOIN matches m ON m.id = vs.match_id
       JOIN item_reports fr ON fr.id = m.found_report_id
       WHERE vs.match_id = ? AND vs.owner_id = ?
       ORDER BY vs.created_at DESC LIMIT 1`
    )
    .get(params.matchId, params.requestingUserId) as
    | {
        id: string;
        match_id: string;
        owner_id: string;
        status: string;
        attempt_count: number;
        max_attempts: number;
        cooldown_until: string | null;
        lost_report_id: string;
        found_report_id: string;
        finder_id: string;
      }
    | undefined;

  if (!session) {
    return { ok: false as const, statusCode: 404, message: "Verification session not found. Start verification first." };
  }

  if (session.status === "PASSED" || session.status === "ADMIN_APPROVED") {
    return { ok: true as const, verified: true, status: session.status, message: "Ownership already verified." };
  }

  if (session.status === "ADMIN_REVIEW") {
    return {
      ok: false as const,
      statusCode: 423,
      message: "Maximum attempts exceeded. This verification has been escalated for administrator review.",
      status: session.status,
    };
  }

  if (session.cooldown_until && new Date(session.cooldown_until).getTime() > Date.now()) {
    return {
      ok: false as const,
      statusCode: 429,
      message: `Too many failed attempts. Try again after ${session.cooldown_until}.`,
      cooldownUntil: session.cooldown_until,
    };
  }

  const secret = db
    .prepare(`SELECT private_answer_hash, private_answer_salt FROM report_private_secrets WHERE report_id = ?`)
    .get(session.lost_report_id) as { private_answer_hash: string; private_answer_salt: string } | undefined;

  if (!secret) {
    return { ok: false as const, statusCode: 500, message: "Verification secret unavailable." };
  }

  const isMatch = verifyPrivateAnswer(
    params.answer,
    secret.private_answer_hash,
    secret.private_answer_salt
  );

  if (isMatch) {
    db.prepare(
      `UPDATE verification_sessions
       SET status = 'PASSED', attempt_count = attempt_count + 1, completed_at = datetime('now')
       WHERE id = ?`
    ).run(session.id);

    db.prepare(`UPDATE matches SET match_status = 'VERIFIED', updated_at = datetime('now') WHERE id = ?`).run(
      session.match_id
    );
    db.prepare(`UPDATE item_reports SET status = 'VERIFIED', updated_at = datetime('now') WHERE id = ?`).run(
      session.lost_report_id
    );

    await createNotification({
      userId: session.owner_id,
      type: "VERIFICATION_SUCCESSFUL",
      title: "Ownership Verification Passed",
      message: "Your private verification succeeded. You can now coordinate handover on the campus map.",
      relatedMatchId: session.match_id,
      actionUrl: `/recovery`,
      sendEmail: true,
    });

    await createNotification({
      userId: session.finder_id,
      type: "VERIFICATION_SUCCESSFUL",
      title: "Matched Owner Verified — Confirm Item Availability",
      message: "The claimant passed ownership verification. Please confirm whether the item is still with you to arrange handover.",
      relatedMatchId: session.match_id,
      actionUrl: `/recovery`,
      sendEmail: true,
    });

    logAgentActivity({
      matchId: session.match_id,
      reportId: session.lost_report_id,
      agentName: "VERIFICATION_AGENT",
      action: "CHECK_PRIVATE_ANSWER",
      executionStatus: "SUCCEEDED",
      result: { outcome: "PASSED" },
      durationMs: Date.now() - started,
    });

    logSecurityAudit({
      actorUserId: params.requestingUserId,
      eventType: "OWNERSHIP_VERIFICATION_PASSED",
      targetType: "match",
      targetId: session.match_id,
      ipAddress: params.ipAddress,
    });

    return {
      ok: true as const,
      verified: true,
      status: "PASSED",
      message: "Ownership verified! Handover coordination is now unlocked.",
    };
  }

  const nextAttempts = session.attempt_count + 1;
  const reachedLimit = nextAttempts >= session.max_attempts;
  const nextStatus = reachedLimit ? "ADMIN_REVIEW" : "FAILED_COOLDOWN";
  const cooldownUntil = reachedLimit
    ? null
    : new Date(Date.now() + 30 * 1000).toISOString(); // short 30s throttle per wrong answer, escalate to ADMIN_REVIEW on max attempts

  db.prepare(
    `UPDATE verification_sessions
     SET attempt_count = ?, status = ?, cooldown_until = ?
     WHERE id = ?`
  ).run(nextAttempts, nextStatus, cooldownUntil, session.id);

  if (reachedLimit) {
    db.prepare(`UPDATE matches SET match_status = 'ADMIN_REVIEW', updated_at = datetime('now') WHERE id = ?`).run(
      session.match_id
    );
  }

  await createNotification({
    userId: session.owner_id,
    type: "VERIFICATION_UNSUCCESSFUL",
    title: reachedLimit ? "Verification Escalated to Admin Review" : "Verification Answer Incorrect",
    message: reachedLimit
      ? "Maximum verification attempts reached. A campus administrator will review this claim."
      : `The answer did not match (${nextAttempts}/${session.max_attempts} attempts used).`,
    relatedMatchId: session.match_id,
    actionUrl: `/verification/${session.match_id}`,
  });

  logAgentActivity({
    matchId: session.match_id,
    reportId: session.lost_report_id,
    agentName: "VERIFICATION_AGENT",
    action: "CHECK_PRIVATE_ANSWER",
    executionStatus: "FAILED",
    result: { attempt: nextAttempts, maxAttempts: session.max_attempts, nextStatus },
    durationMs: Date.now() - started,
  });

  logSecurityAudit({
    actorUserId: params.requestingUserId,
    eventType: "OWNERSHIP_VERIFICATION_FAILED",
    targetType: "match",
    targetId: session.match_id,
    ipAddress: params.ipAddress,
    metadata: { attempt: nextAttempts, escalated: reachedLimit },
  });

  return {
    ok: false as const,
    statusCode: 400,
    verified: false,
    status: nextStatus,
    attemptsRemaining: Math.max(0, session.max_attempts - nextAttempts),
    message: reachedLimit
      ? "Maximum attempts reached. Verification has been escalated for human administrator review."
      : `Verification answer did not match. ${session.max_attempts - nextAttempts} attempt(s) remaining.`,
  };
}
