import { Router } from "express";
import { z } from "zod";
import { getProviderStatus } from "../config/env.js";
import { getDb } from "../db/database.js";
import { requireAuth } from "../middleware/authMiddleware.js";
import { updateHandoverStatus } from "../agents/recoveryAgent/recoveryAgent.js";

const router = Router();

const handoverStatusSchema = z.object({
  action: z.enum(["CONFIRM_AVAILABILITY", "ACCEPT_SCHEDULE", "CONFIRM_HANDOVER", "CANCEL"]),
});

router.patch("/handover/:id/status", requireAuth, async (req, res) => {
  try {
    const parsed = handoverStatusSchema.parse(req.body);
    const result = await updateHandoverStatus({
      handoverId: String(req.params.id),
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: parsed.action,
      ipAddress: req.ip,
    });
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.message });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Invalid handover status request." });
  }
});

router.get("/handovers", requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT hr.*, m.overall_score, m.confidence_tier, m.match_status,
              lr.title AS lost_title, fr.title AS found_title,
              op.full_name AS owner_name, fp.full_name AS finder_name
       FROM handover_requests hr
       JOIN matches m ON m.id = hr.match_id
       JOIN item_reports lr ON lr.id = m.lost_report_id
       JOIN item_reports fr ON fr.id = m.found_report_id
       JOIN profiles op ON op.id = hr.owner_id
       JOIN profiles fp ON fp.id = hr.finder_id
       WHERE hr.owner_id = ? OR hr.finder_id = ?
       ORDER BY hr.created_at DESC`
    )
    .all(req.user!.id, req.user!.id);

  res.json({ handovers: rows });
});

router.get("/notifications", requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`)
    .all(req.user!.id);
  const unread = db
    .prepare(`SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL`)
    .get(req.user!.id) as { count: number };

  res.json({ notifications: rows, unreadCount: unread.count });
});

router.patch("/notifications/:id/read", requireAuth, (req, res) => {
  const db = getDb();
  const result = db
    .prepare(`UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ?`)
    .run(String(req.params.id), req.user!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: "Notification not found." });
    return;
  }
  res.json({ ok: true });
});

router.patch("/notifications/read-all", requireAuth, (req, res) => {
  const db = getDb();
  db.prepare(`UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL`).run(
    req.user!.id
  );
  res.json({ ok: true });
});

router.get("/dashboard/stats", requireAuth, (req, res) => {
  const db = getDb();
  const uid = req.user!.id;

  const personalLost = (
    db.prepare(`SELECT COUNT(*) AS c FROM item_reports WHERE user_id = ? AND report_type = 'LOST'`).get(uid) as {
      c: number;
    }
  ).c;
  const personalFound = (
    db.prepare(`SELECT COUNT(*) AS c FROM item_reports WHERE user_id = ? AND report_type = 'FOUND'`).get(uid) as {
      c: number;
    }
  ).c;
  const activeMatches = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM matches m
         JOIN item_reports lr ON lr.id = m.lost_report_id
         JOIN item_reports fr ON fr.id = m.found_report_id
         WHERE (lr.user_id = ? OR fr.user_id = ?) AND m.match_status NOT IN ('RECOVERED', 'DISMISSED')`
      )
      .get(uid, uid) as { c: number }
  ).c;
  const recoveredBelongings = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM item_reports WHERE user_id = ? AND status = 'RECOVERED'`
      )
      .get(uid) as { c: number }
  ).c;
  const pendingVerifications = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM verification_sessions WHERE owner_id = ? AND status IN ('PENDING', 'FAILED_COOLDOWN', 'ADMIN_REVIEW')`
      )
      .get(uid) as { c: number }
  ).c;

  const recentNotifications = db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`)
    .all(uid);

  const recommendedMatches = db
    .prepare(
      `SELECT m.id, m.overall_score, m.confidence_tier, m.match_status, m.is_demo,
              lr.title AS lost_title, fr.title AS found_title, fr.area_label AS found_area
       FROM matches m
       JOIN item_reports lr ON lr.id = m.lost_report_id
       JOIN item_reports fr ON fr.id = m.found_report_id
       WHERE (lr.user_id = ? OR fr.user_id = ?) AND m.match_status NOT IN ('DISMISSED')
       ORDER BY m.overall_score DESC LIMIT 5`
    )
    .all(uid, uid);

  const recentActivities = db
    .prepare(
      `SELECT a.* FROM agent_activity_logs a
       LEFT JOIN item_reports r ON r.id = a.report_id
       WHERE r.user_id = ? OR ? = 'ADMIN'
       ORDER BY a.created_at DESC LIMIT 12`
    )
    .all(uid, req.user!.role);

  res.json({
    stats: {
      personalLost,
      personalFound,
      activeMatches,
      recoveredBelongings,
      pendingVerifications,
    },
    recentNotifications,
    recommendedMatches,
    recentActivities,
    providers: getProviderStatus(),
  });
});

router.get("/activities", requireAuth, (req, res) => {
  const db = getDb();
  const rows =
    req.user!.role === "ADMIN"
      ? db.prepare(`SELECT * FROM agent_activity_logs ORDER BY created_at DESC LIMIT 80`).all()
      : db
          .prepare(
            `SELECT a.* FROM agent_activity_logs a
             LEFT JOIN item_reports r ON r.id = a.report_id
             WHERE r.user_id = ?
             ORDER BY a.created_at DESC LIMIT 50`
          )
          .all(req.user!.id);

  res.json({ activities: rows });
});

export default router;
