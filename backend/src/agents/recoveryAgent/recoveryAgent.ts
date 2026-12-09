import { getDb } from "../../db/database.js";
import { generateUuid } from "../../utils/crypto.js";
import { logAgentActivity, logSecurityAudit } from "../../services/auditService.js";
import { createNotification } from "../../services/notificationService.js";

const VALID_HANDOVER_TRANSITIONS: Record<string, string[]> = {
  REQUESTED: ["AVAILABILITY_CONFIRMED", "LOCATION_PROPOSED", "CANCELLED"],
  AVAILABILITY_CONFIRMED: ["LOCATION_PROPOSED", "SCHEDULED", "CANCELLED"],
  LOCATION_PROPOSED: ["SCHEDULED", "COMPLETED", "CANCELLED"],
  SCHEDULED: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export async function proposeHandover(params: {
  matchId: string;
  actorUserId: string;
  proposedPlaceId?: string | null;
  proposedPlaceName: string;
  proposedLat: number;
  proposedLng: number;
  proposedTime: string;
}) {
  const started = Date.now();
  const db = getDb();

  const match = db
    .prepare(
      `SELECT m.id, m.match_status, m.lost_report_id, m.found_report_id,
              lr.user_id AS owner_id, fr.user_id AS finder_id
       FROM matches m
       JOIN item_reports lr ON lr.id = m.lost_report_id
       JOIN item_reports fr ON fr.id = m.found_report_id
       WHERE m.id = ?`
    )
    .get(params.matchId) as
    | {
        id: string;
        match_status: string;
        lost_report_id: string;
        found_report_id: string;
        owner_id: string;
        finder_id: string;
      }
    | undefined;

  if (!match) {
    return { ok: false as const, statusCode: 404, message: "Match not found." };
  }

  if (match.owner_id !== params.actorUserId && match.finder_id !== params.actorUserId) {
    return { ok: false as const, statusCode: 403, message: "Only verified match participants may coordinate handover." };
  }

  if (!["VERIFIED", "HANDOVER_PROPOSED", "HANDOVER_CONFIRMED"].includes(match.match_status)) {
    return {
      ok: false as const,
      statusCode: 400,
      message: `Handover cannot be scheduled while match status is '${match.match_status}'. Complete verification first.`,
    };
  }

  const existing = db
    .prepare(`SELECT id FROM handover_requests WHERE match_id = ?`)
    .get(match.id) as { id: string } | undefined;

  const handoverId = existing?.id ?? generateUuid();
  const isFinder = params.actorUserId === match.finder_id;

  if (existing) {
    db.prepare(
      `UPDATE handover_requests
       SET proposed_place_id = ?, proposed_place_name = ?, proposed_lat = ?, proposed_lng = ?,
           proposed_time = ?, finder_confirmed_available = CASE WHEN ? = 1 THEN 1 ELSE finder_confirmed_available END,
           status = 'LOCATION_PROPOSED'
       WHERE id = ?`
    ).run(
      params.proposedPlaceId ?? null,
      params.proposedPlaceName,
      params.proposedLat,
      params.proposedLng,
      params.proposedTime,
      isFinder ? 1 : 0,
      handoverId
    );
  } else {
    db.prepare(
      `INSERT INTO handover_requests
         (id, match_id, owner_id, finder_id, proposed_place_id, proposed_place_name, proposed_lat, proposed_lng, proposed_time, finder_confirmed_available, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'LOCATION_PROPOSED')`
    ).run(
      handoverId,
      match.id,
      match.owner_id,
      match.finder_id,
      params.proposedPlaceId ?? null,
      params.proposedPlaceName,
      params.proposedLat,
      params.proposedLng,
      params.proposedTime,
      isFinder ? 1 : 0
    );
  }

  db.prepare(`UPDATE matches SET match_status = 'HANDOVER_PROPOSED', updated_at = datetime('now') WHERE id = ?`).run(
    match.id
  );
  db.prepare(
    `UPDATE item_reports SET status = 'HANDOVER_PENDING', updated_at = datetime('now') WHERE id IN (?, ?)`
  ).run(match.lost_report_id, match.found_report_id);

  const otherPartyId = params.actorUserId === match.owner_id ? match.finder_id : match.owner_id;
  await createNotification({
    userId: otherPartyId,
    type: "HANDOVER_PROPOSED",
    title: "Handover Location Proposed",
    message: `A campus handover point (${params.proposedPlaceName}) has been proposed. Review and navigate from Recovery Tracker.`,
    relatedMatchId: match.id,
    actionUrl: `/recovery`,
    sendEmail: true,
  });

  logAgentActivity({
    matchId: match.id,
    agentName: "RECOVERY_AGENT",
    action: "PROPOSE_HANDOVER",
    executionStatus: "SUCCEEDED",
    result: { handoverId, proposedPlaceName: params.proposedPlaceName },
    durationMs: Date.now() - started,
  });

  const handover = db.prepare(`SELECT * FROM handover_requests WHERE id = ?`).get(handoverId);
  return { ok: true as const, handover };
}

export async function updateHandoverStatus(params: {
  handoverId: string;
  actorUserId: string;
  actorRole: "STUDENT" | "ADMIN";
  action: "CONFIRM_AVAILABILITY" | "ACCEPT_SCHEDULE" | "CONFIRM_HANDOVER" | "CANCEL";
  ipAddress?: string;
}) {
  const started = Date.now();
  const db = getDb();

  const handover = db
    .prepare(
      `SELECT hr.*, m.lost_report_id, m.found_report_id
       FROM handover_requests hr
       JOIN matches m ON m.id = hr.match_id
       WHERE hr.id = ?`
    )
    .get(params.handoverId) as
    | {
        id: string;
        match_id: string;
        owner_id: string;
        finder_id: string;
        proposed_place_name: string | null;
        finder_confirmed_available: number;
        owner_confirmed_handover: number;
        finder_confirmed_handover: number;
        status: string;
        lost_report_id: string;
        found_report_id: string;
      }
    | undefined;

  if (!handover) {
    return { ok: false as const, statusCode: 404, message: "Handover request not found." };
  }

  const isOwner = handover.owner_id === params.actorUserId;
  const isFinder = handover.finder_id === params.actorUserId;
  const isAdmin = params.actorRole === "ADMIN";

  if (!isOwner && !isFinder && !isAdmin) {
    logSecurityAudit({
      actorUserId: params.actorUserId,
      eventType: "UNAUTHORIZED_HANDOVER_TRANSITION",
      targetType: "handover_request",
      targetId: handover.id,
      ipAddress: params.ipAddress,
    });
    return { ok: false as const, statusCode: 403, message: "Unauthorised handover state transition." };
  }

  if (params.action === "CONFIRM_AVAILABILITY") {
    if (!isFinder && !isAdmin) {
      return { ok: false as const, statusCode: 403, message: "Only the finder can confirm item availability." };
    }
    const nextStatus = handover.status === "REQUESTED" ? "AVAILABILITY_CONFIRMED" : handover.status;
    db.prepare(`UPDATE handover_requests SET finder_confirmed_available = 1, status = ? WHERE id = ?`).run(
      nextStatus,
      handover.id
    );
    await createNotification({
      userId: handover.owner_id,
      type: "FINDER_CONFIRMED_AVAILABILITY",
      title: "Finder Confirmed Item Availability",
      message: "The finder confirmed the item is ready for campus handover.",
      relatedMatchId: handover.match_id,
      actionUrl: `/recovery`,
    });
  } else if (params.action === "ACCEPT_SCHEDULE") {
    const allowed = VALID_HANDOVER_TRANSITIONS[handover.status] ?? [];
    if (!allowed.includes("SCHEDULED") && handover.status !== "SCHEDULED") {
      return { ok: false as const, statusCode: 400, message: `Cannot schedule from state '${handover.status}'.` };
    }
    db.prepare(`UPDATE handover_requests SET status = 'SCHEDULED' WHERE id = ?`).run(handover.id);
    db.prepare(`UPDATE matches SET match_status = 'HANDOVER_CONFIRMED', updated_at = datetime('now') WHERE id = ?`).run(
      handover.match_id
    );
    const otherId = isOwner ? handover.finder_id : handover.owner_id;
    await createNotification({
      userId: otherId,
      type: "HANDOVER_CONFIRMED",
      title: "Handover Schedule Confirmed",
      message: `Handover confirmed at ${handover.proposed_place_name ?? "designated campus spot"}.`,
      relatedMatchId: handover.match_id,
      actionUrl: `/recovery`,
    });
  } else if (params.action === "CONFIRM_HANDOVER") {
    if (["COMPLETED", "CANCELLED"].includes(handover.status)) {
      return { ok: false as const, statusCode: 400, message: `Handover is already '${handover.status}'.` };
    }

    const ownerDone = isOwner ? 1 : handover.owner_confirmed_handover;
    const finderDone = isFinder ? 1 : handover.finder_confirmed_handover;
    const bothDone = Boolean(ownerDone && finderDone);

    db.prepare(
      `UPDATE handover_requests
       SET owner_confirmed_handover = ?, finder_confirmed_handover = ?,
           status = CASE WHEN ? = 1 THEN 'COMPLETED' ELSE status END,
           completed_at = CASE WHEN ? = 1 THEN datetime('now') ELSE completed_at END
       WHERE id = ?`
    ).run(ownerDone, finderDone, bothDone ? 1 : 0, bothDone ? 1 : 0, handover.id);

    if (bothDone) {
      db.prepare(`UPDATE matches SET match_status = 'RECOVERED', updated_at = datetime('now') WHERE id = ?`).run(
        handover.match_id
      );
      db.prepare(
        `UPDATE item_reports SET status = 'RECOVERED', item_available = 0, updated_at = datetime('now') WHERE id IN (?, ?)`
      ).run(handover.lost_report_id, handover.found_report_id);

      await createNotification({
        userId: handover.owner_id,
        type: "ITEM_RECOVERED",
        title: "Item Marked as Recovered!",
        message: "Both parties confirmed the campus handover. Case closed as RECOVERED.",
        relatedMatchId: handover.match_id,
        actionUrl: `/recovery`,
        sendEmail: true,
      });
      await createNotification({
        userId: handover.finder_id,
        type: "ITEM_RECOVERED",
        title: "Recovery Completed — Thank You!",
        message: "Both parties confirmed the handover. Thank you for helping Aurora campus!",
        relatedMatchId: handover.match_id,
        actionUrl: `/recovery`,
        sendEmail: true,
      });
    } else {
      const otherId = isOwner ? handover.finder_id : handover.owner_id;
      await createNotification({
        userId: otherId,
        type: "HANDOVER_CONFIRMED",
        title: "Handover Confirmation Recorded",
        message: "The other party confirmed the handover. Please confirm on your end to complete recovery.",
        relatedMatchId: handover.match_id,
        actionUrl: `/recovery`,
      });
    }
  } else if (params.action === "CANCEL") {
    if (handover.status === "COMPLETED") {
      return { ok: false as const, statusCode: 400, message: "Completed handovers cannot be cancelled." };
    }
    db.prepare(`UPDATE handover_requests SET status = 'CANCELLED' WHERE id = ?`).run(handover.id);
    db.prepare(`UPDATE matches SET match_status = 'VERIFIED', updated_at = datetime('now') WHERE id = ?`).run(
      handover.match_id
    );
  }

  logAgentActivity({
    matchId: handover.match_id,
    agentName: "RECOVERY_AGENT",
    action: params.action,
    executionStatus: "SUCCEEDED",
    result: { handoverId: handover.id },
    durationMs: Date.now() - started,
  });

  const updated = db.prepare(`SELECT * FROM handover_requests WHERE id = ?`).get(handover.id);
  return { ok: true as const, handover: updated };
}
