import { getDb } from "../db/database.js";
import { readStoredImageBuffer } from "../services/storageService.js";
import { logAgentActivity } from "../services/auditService.js";
import { createNotification } from "../services/notificationService.js";
import { generateUuid } from "../utils/crypto.js";
import { runDescriptionAgent } from "../agents/descriptionAgent/descriptionAgent.js";
import { evaluateMatchCandidate, type ReportForMatching } from "../agents/matchingAgent/matchingAgent.js";
import { runVisionAgent } from "../agents/visionAgent/visionAgent.js";
import type { DescriptionIntelligence, StructuredVisionAnalysis } from "../types/domain.js";
import { env } from "../config/env.js";

interface RawReportRow {
  id: string;
  user_id: string;
  report_type: "LOST" | "FOUND";
  title: string;
  category: string;
  description: string;
  brand: string | null;
  primary_colour: string;
  secondary_colour: string | null;
  distinctive_marks: string | null;
  image_path: string | null;
  image_mime_type: string | null;
  ai_analysis: string | null;
  ai_status: string;
  description_intelligence: string | null;
  description_embedding: string | null;
  image_embedding: string | null;
  campus_place_id: string | null;
  area_label: string | null;
  latitude: number;
  longitude: number;
  event_timestamp: string;
  item_available: number;
  is_demo: number;
  status: string;
}

function toReportForMatching(row: RawReportRow): ReportForMatching {
  return {
    id: row.id,
    userId: row.user_id,
    reportType: row.report_type,
    title: row.title,
    category: row.category,
    description: row.description,
    brand: row.brand,
    primaryColour: row.primary_colour,
    secondaryColour: row.secondary_colour,
    distinctiveMarks: row.distinctive_marks,
    aiAnalysis: row.ai_analysis ? (JSON.parse(row.ai_analysis) as StructuredVisionAnalysis) : null,
    descriptionIntelligence: row.description_intelligence
      ? (JSON.parse(row.description_intelligence) as DescriptionIntelligence)
      : null,
    descriptionEmbedding: row.description_embedding ? (JSON.parse(row.description_embedding) as number[]) : null,
    imageEmbedding: row.image_embedding ? (JSON.parse(row.image_embedding) as number[]) : null,
    campusPlaceId: row.campus_place_id,
    areaLabel: row.area_label,
    latitude: row.latitude,
    longitude: row.longitude,
    eventTimestamp: row.event_timestamp,
  };
}

export async function runAutonomousInvestigation(
  reportId: string,
  options: { forceReanalyze?: boolean } = {}
): Promise<{
  ok: boolean;
  aiStatus: string;
  matchesFound: number;
  error?: string;
}> {
  const started = Date.now();
  const db = getDb();

  const report = db.prepare(`SELECT * FROM item_reports WHERE id = ?`).get(reportId) as RawReportRow | undefined;
  if (!report) {
    return { ok: false, aiStatus: "FAILED", matchesFound: 0, error: "Report not found." };
  }

  db.prepare(`UPDATE item_reports SET status = CASE WHEN status = 'OPEN' THEN 'PROCESSING' ELSE status END, ai_status = 'PROCESSING', updated_at = datetime('now') WHERE id = ?`).run(
    reportId
  );

  logAgentActivity({
    reportId,
    agentName: "CENTRAL_ORCHESTRATOR",
    action: "INVESTIGATION_STARTED",
    executionStatus: "STARTED",
    result: { reportType: report.report_type, isDemo: Boolean(report.is_demo) },
  });

  // 1. Vision Agent (avoid redundant re-analysis if already completed unless forced)
  let aiStatus: "COMPLETED" | "FALLBACK" | "FAILED" | "PENDING" = "COMPLETED";
  let aiError: string | null = null;

  if (!report.ai_analysis || options.forceReanalyze) {
    const imgBuf = report.image_path ? readStoredImageBuffer(report.image_path) : null;
    const visionRes = await runVisionAgent({
      reportId,
      imageBuffer: imgBuf,
      mimeType: report.image_mime_type,
      userHints: {
        title: report.title,
        category: report.category,
        primaryColour: report.primary_colour,
        secondaryColour: report.secondary_colour,
        brand: report.brand,
        distinctiveMarks: report.distinctive_marks,
      },
    });

    if (visionRes.status === "COMPLETED") aiStatus = "COMPLETED";
    else if (visionRes.status === "FALLBACK") aiStatus = "FALLBACK";
    else if (visionRes.status === "FAILED") {
      aiStatus = "FAILED";
      aiError = visionRes.error ?? "Vision analysis failed";
    } else {
      aiStatus = "COMPLETED";
    }

    db.prepare(
      `UPDATE item_reports
       SET ai_analysis = ?, image_embedding = ?, ai_status = ?, ai_error = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      visionRes.analysis ? JSON.stringify(visionRes.analysis) : null,
      visionRes.imageEmbedding ? JSON.stringify(visionRes.imageEmbedding) : null,
      aiStatus,
      aiError,
      reportId
    );
  }

  // 2. Description Agent
  if (!report.description_intelligence || options.forceReanalyze) {
    const descRes = await runDescriptionAgent({
      reportId,
      title: report.title,
      category: report.category,
      description: report.description,
      brand: report.brand,
      primaryColour: report.primary_colour,
      secondaryColour: report.secondary_colour,
      distinctiveMarks: report.distinctive_marks,
    });

    db.prepare(
      `UPDATE item_reports
       SET description_intelligence = ?, description_embedding = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(JSON.stringify(descRes.intelligence), JSON.stringify(descRes.embedding), reportId);
  }

  // Reload enriched report
  const enriched = db.prepare(`SELECT * FROM item_reports WHERE id = ?`).get(reportId) as unknown as RawReportRow;
  const sourceModel = toReportForMatching(enriched);

  // 3. Retrieve ONLY opposite-type active reports (never LOST-LOST or FOUND-FOUND, and isolate demo vs real reports)
  const oppositeType = enriched.report_type === "LOST" ? "FOUND" : "LOST";
  const candidates = db
    .prepare(
      `SELECT * FROM item_reports
       WHERE report_type = ?
         AND status NOT IN ('RECOVERED', 'CLOSED')
         AND item_available = 1
         AND is_demo = ?
         AND user_id <> ?`
    )
    .all(oppositeType, enriched.is_demo, enriched.user_id) as unknown as RawReportRow[];

  let matchesSaved = 0;

  for (const candRow of candidates) {
    const candModel = toReportForMatching(candRow);
    const lost = enriched.report_type === "LOST" ? sourceModel : candModel;
    const found = enriched.report_type === "FOUND" ? sourceModel : candModel;

    const matchResult = evaluateMatchCandidate(lost, found);
    if (!matchResult.passesLowThreshold) continue;

    // Idempotent upsert using UNIQUE(lost_report_id, found_report_id)
    const existingMatch = db
      .prepare(`SELECT id, overall_score, match_status FROM matches WHERE lost_report_id = ? AND found_report_id = ?`)
      .get(lost.id, found.id) as { id: string; overall_score: number; match_status: string } | undefined;

    let matchId = existingMatch?.id;
    let shouldNotify = false;

    if (existingMatch) {
      db.prepare(
        `UPDATE matches
         SET visual_score = ?, description_score = ?, location_score = ?, time_score = ?,
             overall_score = ?, confidence_tier = ?, evidence_explanation = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        matchResult.visualScore,
        matchResult.descriptionScore,
        matchResult.locationScore,
        matchResult.timeScore,
        matchResult.overallScore,
        matchResult.confidenceTier,
        JSON.stringify(matchResult.explanation),
        existingMatch.id
      );
    } else {
      matchId = generateUuid();
      db.prepare(
        `INSERT INTO matches
           (id, lost_report_id, found_report_id, visual_score, description_score, location_score, time_score, overall_score, confidence_tier, evidence_explanation, match_status, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CANDIDATE', ?)`
      ).run(
        matchId,
        lost.id,
        found.id,
        matchResult.visualScore,
        matchResult.descriptionScore,
        matchResult.locationScore,
        matchResult.timeScore,
        matchResult.overallScore,
        matchResult.confidenceTier,
        JSON.stringify(matchResult.explanation),
        enriched.is_demo
      );
      shouldNotify = matchResult.overallScore >= env.MATCH_THRESHOLD_MEDIUM;
    }

    matchesSaved++;

    // Update report status to POTENTIAL_MATCH if still OPEN or PROCESSING
    db.prepare(
      `UPDATE item_reports
       SET status = CASE WHEN status IN ('OPEN', 'PROCESSING') THEN 'POTENTIAL_MATCH' ELSE status END,
           updated_at = datetime('now')
       WHERE id IN (?, ?)`
    ).run(lost.id, found.id);

    logAgentActivity({
      matchId,
      reportId,
      agentName: "MATCHING_AGENT",
      action: "EVALUATE_PAIR",
      executionStatus: "SUCCEEDED",
      result: {
        lostReportId: lost.id,
        foundReportId: found.id,
        overallScore: matchResult.overallScore,
        tier: matchResult.confidenceTier,
      },
    });

    if (shouldNotify && matchId) {
      await createNotification({
        userId: lost.userId,
        type: "POTENTIAL_MATCH",
        title: `Potential Match Found (${Math.round(matchResult.overallScore)}%)`,
        message: `FINDR detected a ${matchResult.confidenceTier}-confidence match for '${lost.title}'. Inspect evidence and verify ownership.`,
        relatedMatchId: matchId,
        relatedReportId: lost.id,
        actionUrl: `/matches/${matchId}`,
        sendEmail: true,
      });
    }
  }

  // If no candidate met threshold, return status from PROCESSING -> OPEN
  if (matchesSaved === 0) {
    db.prepare(
      `UPDATE item_reports
       SET status = CASE WHEN status = 'PROCESSING' THEN 'OPEN' ELSE status END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(reportId);
  }

  logAgentActivity({
    reportId,
    agentName: "CENTRAL_ORCHESTRATOR",
    action: "INVESTIGATION_COMPLETED",
    executionStatus: aiStatus === "FAILED" ? "FAILED" : aiStatus === "FALLBACK" ? "FALLBACK" : "SUCCEEDED",
    result: { aiStatus, candidatesEvaluated: candidates.length, matchesSaved },
    durationMs: Date.now() - started,
  });

  return {
    ok: true,
    aiStatus,
    matchesFound: matchesSaved,
    ...(aiError ? { error: aiError } : {}),
  };
}
