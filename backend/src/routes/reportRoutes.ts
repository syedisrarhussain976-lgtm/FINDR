import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { getDb } from "../db/database.js";
import { requireAuth } from "../middleware/authMiddleware.js";
import { runAutonomousInvestigation } from "../orchestrator/investigationOrchestrator.js";
import { processAndStoreItemImage } from "../services/storageService.js";
import { logSecurityAudit } from "../services/auditService.js";
import { generateUuid, hashPrivateAnswer } from "../utils/crypto.js";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

const createReportSchema = z.object({
  reportType: z.enum(["LOST", "FOUND"]),
  title: z.string().min(2).max(120),
  category: z.string().min(2).max(60),
  description: z.string().min(6).max(2000),
  brand: z.string().max(80).optional().nullable(),
  primaryColour: z.string().min(2).max(40),
  secondaryColour: z.string().max(40).optional().nullable(),
  distinctiveMarks: z.string().max(500).optional().nullable(),
  additionalDetails: z.string().max(1000).optional().nullable(),
  campusPlaceId: z.string().optional().nullable(),
  areaLabel: z.string().max(120).optional().nullable(),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  eventTimestamp: z.string().min(4),
  itemAvailable: z.preprocess((v) => v === "false" ? false : v === "true" ? true : v, z.boolean().optional().default(true)),
  privateQuestion: z.string().min(5).max(300).optional(),
  privateAnswer: z.string().min(1).max(200).optional(),
  isDemo: z.preprocess((v) => v === "true" || v === true, z.boolean().optional().default(false)),
});

function sanitizeReportRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    userId: row.user_id,
    campusId: row.campus_id,
    reportType: row.report_type,
    title: row.title,
    category: row.category,
    description: row.description,
    brand: row.brand,
    primaryColour: row.primary_colour,
    secondaryColour: row.secondary_colour,
    distinctiveMarks: row.distinctive_marks,
    additionalDetails: row.additional_details,
    imagePath: row.image_path,
    aiAnalysis: row.ai_analysis ? JSON.parse(String(row.ai_analysis)) : null,
    aiStatus: row.ai_status,
    aiError: row.ai_error,
    campusPlaceId: row.campus_place_id,
    areaLabel: row.area_label,
    latitude: row.latitude,
    longitude: row.longitude,
    eventTimestamp: row.event_timestamp,
    itemAvailable: Boolean(row.item_available),
    isDemo: Boolean(row.is_demo),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

router.post("/", requireAuth, upload.single("image"), async (req, res) => {
  try {
    const parsed = createReportSchema.parse(req.body);

    if (parsed.reportType === "LOST" && (!parsed.privateQuestion || !parsed.privateAnswer)) {
      res.status(400).json({
        error: "Lost item reports require at least one private verification question and answer.",
      });
      return;
    }

    const eventDate = new Date(parsed.eventTimestamp);
    if (Number.isNaN(eventDate.getTime())) {
      res.status(400).json({ error: "Invalid eventTimestamp format." });
      return;
    }

    let imagePath: string | null = null;
    let imageMimeType: string | null = null;
    if (req.file) {
      const stored = await processAndStoreItemImage(req.file.buffer, req.file.mimetype, "items");
      imagePath = stored.imagePath;
      imageMimeType = stored.mimeType;
    }

    const db = getDb();
    const reportId = generateUuid();
    const allowDemo = req.user!.role === "ADMIN" ? parsed.isDemo : false;

    db.prepare(
      `INSERT INTO item_reports
         (id, user_id, campus_id, report_type, title, category, description, brand, primary_colour, secondary_colour,
          distinctive_marks, additional_details, image_path, image_mime_type, campus_place_id, area_label,
          latitude, longitude, event_timestamp, item_available, is_demo, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')`
    ).run(
      reportId,
      req.user!.id,
      req.user!.campusId,
      parsed.reportType,
      parsed.title.trim(),
      parsed.category.trim(),
      parsed.description.trim(),
      parsed.brand?.trim() || null,
      parsed.primaryColour.trim(),
      parsed.secondaryColour?.trim() || null,
      parsed.distinctiveMarks?.trim() || null,
      parsed.additionalDetails?.trim() || null,
      imagePath,
      imageMimeType,
      parsed.campusPlaceId || null,
      parsed.areaLabel?.trim() || null,
      parsed.latitude,
      parsed.longitude,
      eventDate.toISOString(),
      parsed.itemAvailable ? 1 : 0,
      allowDemo ? 1 : 0
    );

    if (parsed.reportType === "LOST" && parsed.privateQuestion && parsed.privateAnswer) {
      const secret = hashPrivateAnswer(parsed.privateAnswer);
      db.prepare(
        `INSERT INTO report_private_secrets (id, report_id, owner_id, private_question, private_answer_hash, private_answer_salt)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(generateUuid(), reportId, req.user!.id, parsed.privateQuestion.trim(), secret.hash, secret.salt);
    }

    const investigation = await runAutonomousInvestigation(reportId);
    const createdRow = db.prepare(`SELECT * FROM item_reports WHERE id = ?`).get(reportId) as Record<string, unknown>;

    res.status(201).json({
      report: sanitizeReportRow(createdRow),
      investigation,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to submit report." });
  }
});

router.get("/", requireAuth, (req, res) => {
  const db = getDb();
  const mine = req.query.mine === "true";
  const reportType = req.query.reportType as string | undefined;
  const status = req.query.status as string | undefined;
  const includeDemo = req.query.includeDemo !== "false";

  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (mine) {
    clauses.push("user_id = ?");
    params.push(req.user!.id);
  } else if (req.user!.role !== "ADMIN") {
    // Non-admins only see their own reports or open/matched campus reports (never exposing personal info)
    clauses.push("(user_id = ? OR status NOT IN ('CLOSED'))");
    params.push(req.user!.id);
  }

  if (reportType === "LOST" || reportType === "FOUND") {
    clauses.push("report_type = ?");
    params.push(reportType);
  }
  if (status) {
    clauses.push("status = ?");
    params.push(status);
  }
  if (!includeDemo) {
    clauses.push("is_demo = 0");
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db
    .prepare(`SELECT * FROM item_reports ${where} ORDER BY created_at DESC LIMIT 100`)
    .all(...params) as Record<string, unknown>[];

  res.json({ reports: rows.map(sanitizeReportRow) });
});

router.get("/:id", requireAuth, (req, res) => {
  const id = String(req.params.id);
  const db = getDb();
  const row = db.prepare(`SELECT * FROM item_reports WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    res.status(404).json({ error: "Report not found." });
    return;
  }

  const isOwner = row.user_id === req.user!.id;
  const logs =
    isOwner || req.user!.role === "ADMIN"
      ? db
          .prepare(`SELECT * FROM agent_activity_logs WHERE report_id = ? ORDER BY created_at DESC LIMIT 30`)
          .all(id)
      : [];

  res.json({
    report: sanitizeReportRow(row),
    isOwner,
    agentLogs: logs,
  });
});

const patchReportSchema = z.object({
  title: z.string().min(2).max(120).optional(),
  description: z.string().min(6).max(2000).optional(),
  brand: z.string().max(80).optional().nullable(),
  primaryColour: z.string().min(2).max(40).optional(),
  secondaryColour: z.string().max(40).optional().nullable(),
  distinctiveMarks: z.string().max(500).optional().nullable(),
  itemAvailable: z.boolean().optional(),
  aiAnalysisOverride: z
    .object({
      category: z.string(),
      object_type: z.string(),
      primary_colour: z.string(),
      secondary_colour: z.string(),
      brand: z.string(),
      material: z.string(),
      shape: z.string(),
      distinctive_features: z.array(z.string()),
    })
    .optional(),
});

router.patch("/:id", requireAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const db = getDb();
    const existing = db.prepare(`SELECT * FROM item_reports WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;

    if (!existing) {
      res.status(404).json({ error: "Report not found." });
      return;
    }
    if (existing.user_id !== req.user!.id && req.user!.role !== "ADMIN") {
      res.status(403).json({ error: "You do not have permission to edit this report." });
      return;
    }

    const parsed = patchReportSchema.parse(req.body);

    let nextAiAnalysis = existing.ai_analysis ? JSON.parse(String(existing.ai_analysis)) : null;
    if (parsed.aiAnalysisOverride) {
      nextAiAnalysis = {
        ...nextAiAnalysis,
        ...parsed.aiAnalysisOverride,
        visible_identifying_marks: nextAiAnalysis?.visible_identifying_marks ?? [],
        confidence_notes: [
          ...(nextAiAnalysis?.confidence_notes ?? []),
          "Attributes verified/corrected by reporter.",
        ],
        analysis_source: "user_edited",
        analyzed_at: new Date().toISOString(),
      };
    }

    db.prepare(
      `UPDATE item_reports
       SET title = COALESCE(?, title),
           description = COALESCE(?, description),
           brand = COALESCE(?, brand),
           primary_colour = COALESCE(?, primary_colour),
           secondary_colour = COALESCE(?, secondary_colour),
           distinctive_marks = COALESCE(?, distinctive_marks),
           item_available = COALESCE(?, item_available),
           ai_analysis = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      parsed.title ?? null,
      parsed.description ?? null,
      parsed.brand ?? null,
      parsed.primaryColour ?? null,
      parsed.secondaryColour ?? null,
      parsed.distinctiveMarks ?? null,
      parsed.itemAvailable === undefined ? null : parsed.itemAvailable ? 1 : 0,
      nextAiAnalysis ? JSON.stringify(nextAiAnalysis) : null,
      id
    );

    const investigation = await runAutonomousInvestigation(id, { forceReanalyze: false });
    const updated = db.prepare(`SELECT * FROM item_reports WHERE id = ?`).get(id) as Record<string, unknown>;

    res.json({ report: sanitizeReportRow(updated), investigation });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to update report." });
  }
});

router.post("/:id/retry-ai", requireAuth, async (req, res) => {
  const id = String(req.params.id);
  const db = getDb();
  const existing = db.prepare(`SELECT user_id FROM item_reports WHERE id = ?`).get(id) as
    | { user_id: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: "Report not found." });
    return;
  }
  if (existing.user_id !== req.user!.id && req.user!.role !== "ADMIN") {
    res.status(403).json({ error: "Not authorized to retry AI analysis for this report." });
    return;
  }
  const investigation = await runAutonomousInvestigation(id, { forceReanalyze: true });
  res.json({ ok: true, investigation });
});

router.delete("/:id", requireAuth, (req, res) => {
  const id = String(req.params.id);
  const db = getDb();
  const existing = db.prepare(`SELECT user_id FROM item_reports WHERE id = ?`).get(id) as
    | { user_id: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: "Report not found." });
    return;
  }
  if (existing.user_id !== req.user!.id && req.user!.role !== "ADMIN") {
    res.status(403).json({ error: "Only the report creator or an administrator may delete this report." });
    return;
  }

  db.prepare(`DELETE FROM item_reports WHERE id = ?`).run(id);
  logSecurityAudit({
    actorUserId: req.user!.id,
    eventType: "REPORT_DELETED",
    targetType: "item_report",
    targetId: id,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

export default router;
