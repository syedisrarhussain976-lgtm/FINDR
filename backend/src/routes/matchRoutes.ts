import { Router } from "express";
import { z } from "zod";
import { getDb } from "../db/database.js";
import { requireAuth, verificationRateLimiter } from "../middleware/authMiddleware.js";
import { startVerificationSession, submitVerificationAnswer } from "../agents/verificationAgent/verificationAgent.js";
import { proposeHandover } from "../agents/recoveryAgent/recoveryAgent.js";

const router = Router();

function formatMatchRow(row: Record<string, unknown>, viewerId: string, viewerRole: string) {
  const isOwner = row.lost_owner_id === viewerId;
  const isFinder = row.found_owner_id === viewerId;
  return {
    id: row.id,
    lostReportId: row.lost_report_id,
    foundReportId: row.found_report_id,
    visualScore: row.visual_score,
    descriptionScore: row.description_score,
    locationScore: row.location_score,
    timeScore: row.time_score,
    overallScore: row.overall_score,
    confidenceTier: row.confidence_tier,
    evidenceExplanation: row.evidence_explanation ? JSON.parse(String(row.evidence_explanation)) : null,
    matchStatus: row.match_status,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    viewerRoleInMatch: isOwner ? "OWNER" : isFinder ? "FINDER" : viewerRole === "ADMIN" ? "ADMIN" : "VIEWER",
    lostItem: {
      id: row.lost_report_id,
      title: row.lost_title,
      category: row.lost_category,
      description: row.lost_description,
      primaryColour: row.lost_colour,
      brand: row.lost_brand,
      imagePath: row.lost_image_path,
      areaLabel: row.lost_area_label,
      latitude: row.lost_lat,
      longitude: row.lost_lng,
      eventTimestamp: row.lost_ts,
      aiAnalysis: row.lost_ai ? JSON.parse(String(row.lost_ai)) : null,
    },
    foundItem: {
      id: row.found_report_id,
      title: row.found_title,
      category: row.found_category,
      description: row.found_description,
      primaryColour: row.found_colour,
      brand: row.found_brand,
      imagePath: row.found_image_path,
      areaLabel: row.found_area_label,
      latitude: row.found_lat,
      longitude: row.found_lng,
      eventTimestamp: row.found_ts,
      itemAvailable: Boolean(row.found_available),
      aiAnalysis: row.found_ai ? JSON.parse(String(row.found_ai)) : null,
    },
  };
}

const MATCH_JOIN_SELECT = `
  SELECT m.*,
         lr.user_id AS lost_owner_id, lr.title AS lost_title, lr.category AS lost_category,
         lr.description AS lost_description, lr.primary_colour AS lost_colour, lr.brand AS lost_brand,
         lr.image_path AS lost_image_path, lr.area_label AS lost_area_label,
         lr.latitude AS lost_lat, lr.longitude AS lost_lng, lr.event_timestamp AS lost_ts,
         lr.ai_analysis AS lost_ai,
         fr.user_id AS found_owner_id, fr.title AS found_title, fr.category AS found_category,
         fr.description AS found_description, fr.primary_colour AS found_colour, fr.brand AS found_brand,
         fr.image_path AS found_image_path, fr.area_label AS found_area_label,
         fr.latitude AS found_lat, fr.longitude AS found_lng, fr.event_timestamp AS found_ts,
         fr.item_available AS found_available, fr.ai_analysis AS found_ai
  FROM matches m
  JOIN item_reports lr ON lr.id = m.lost_report_id
  JOIN item_reports fr ON fr.id = m.found_report_id
`;

router.get("/", requireAuth, (req, res) => {
  const db = getDb();
  const isAdmin = req.user!.role === "ADMIN";
  const rows = (
    isAdmin
      ? db.prepare(`${MATCH_JOIN_SELECT} ORDER BY m.overall_score DESC, m.created_at DESC LIMIT 100`).all()
      : db
          .prepare(
            `${MATCH_JOIN_SELECT}
             WHERE lr.user_id = ? OR fr.user_id = ?
             ORDER BY m.overall_score DESC, m.created_at DESC LIMIT 100`
          )
          .all(req.user!.id, req.user!.id)
  ) as Record<string, unknown>[];

  res.json({ matches: rows.map((r) => formatMatchRow(r, req.user!.id, req.user!.role)) });
});

router.get("/:id", requireAuth, (req, res) => {
  const id = String(req.params.id);
  const db = getDb();
  const row = db.prepare(`${MATCH_JOIN_SELECT} WHERE m.id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    res.status(404).json({ error: "Match not found." });
    return;
  }

  const isParticipant = row.lost_owner_id === req.user!.id || row.found_owner_id === req.user!.id;
  if (!isParticipant && req.user!.role !== "ADMIN") {
    res.status(403).json({ error: "You are not authorized to view this match." });
    return;
  }

  const verificationSession = db
    .prepare(
      `SELECT id, prompt_question, status, attempt_count, max_attempts, cooldown_until, completed_at
       FROM verification_sessions WHERE match_id = ? ORDER BY created_at DESC LIMIT 1`
    )
    .get(id);

  const handover = db.prepare(`SELECT * FROM handover_requests WHERE match_id = ?`).get(id);
  const agentLogs = db
    .prepare(`SELECT * FROM agent_activity_logs WHERE match_id = ? ORDER BY created_at DESC LIMIT 30`)
    .all(id);

  res.json({
    match: formatMatchRow(row, req.user!.id, req.user!.role),
    verificationSession: verificationSession ?? null,
    handover: handover ?? null,
    agentLogs,
  });
});

router.post("/:id/claim", requireAuth, verificationRateLimiter, async (req, res) => {
  const result = await startVerificationSession({
    matchId: String(req.params.id),
    requestingUserId: req.user!.id,
    ipAddress: req.ip,
  });
  if (!result.ok) {
    res.status(result.statusCode).json({ error: result.message });
    return;
  }
  res.json(result);
});

router.post("/:id/verification/start", requireAuth, verificationRateLimiter, async (req, res) => {
  const result = await startVerificationSession({
    matchId: String(req.params.id),
    requestingUserId: req.user!.id,
    ipAddress: req.ip,
  });
  if (!result.ok) {
    res.status(result.statusCode).json({ error: result.message });
    return;
  }
  res.json(result);
});

const answerSchema = z.object({
  answer: z.string().min(1).max(200),
});

router.post("/:id/verification/answer", requireAuth, verificationRateLimiter, async (req, res) => {
  try {
    const parsed = answerSchema.parse(req.body);
    const result = await submitVerificationAnswer({
      matchId: String(req.params.id),
      requestingUserId: req.user!.id,
      answer: parsed.answer,
      ipAddress: req.ip,
    });
    if (!result.ok) {
      res.status(result.statusCode).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Invalid answer submission." });
  }
});

const handoverSchema = z.object({
  proposedPlaceId: z.string().optional().nullable(),
  proposedPlaceName: z.string().min(2).max(120),
  proposedLat: z.coerce.number().min(-90).max(90),
  proposedLng: z.coerce.number().min(-180).max(180),
  proposedTime: z.string().min(4),
});

router.post("/:id/handover", requireAuth, async (req, res) => {
  try {
    const parsed = handoverSchema.parse(req.body);
    const result = await proposeHandover({
      matchId: String(req.params.id),
      actorUserId: req.user!.id,
      ...parsed,
    });
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.message });
      return;
    }
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Invalid handover proposal." });
  }
});

export default router;
