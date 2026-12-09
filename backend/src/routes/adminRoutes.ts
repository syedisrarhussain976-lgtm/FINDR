import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { getDb } from "../db/database.js";
import { resetDemoDataset } from "../db/seedDemo.js";
import { requireAdmin, requireAuth } from "../middleware/authMiddleware.js";
import { logSecurityAudit } from "../services/auditService.js";
import { updateStudentStatusByAdmin, validateRegNumberSyntax } from "../services/authService.js";
import { haversineDistanceMeters } from "../agents/contextAgent/contextAgent.js";
import { createNotification } from "../services/notificationService.js";
import { processAndStoreItemImage } from "../services/storageService.js";
import { generateUuid, hashQrToken, hashRegNumber, maskRegNumber } from "../utils/crypto.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

router.use(requireAuth, requireAdmin);

// 1. Student Registry CSV Import
const csvImportSchema = z.object({
  csvText: z.string().min(5),
});

router.post("/student-registry/import", (req, res) => {
  try {
    const { csvText } = csvImportSchema.parse(req.body);
    const db = getDb();
    const campus = db.prepare(`SELECT id, reg_number_pattern FROM campuses WHERE code = 'AURORA_BHONGIR'`).get() as {
      id: string;
      reg_number_pattern: string;
    };

    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      res.status(400).json({ error: "CSV must include a header row and at least one student row." });
      return;
    }

    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const regIdx = headers.findIndex((h) => h.includes("registration") || h === "reg_no");
    const nameIdx = headers.findIndex((h) => h.includes("name"));
    const emailIdx = headers.findIndex((h) => h.includes("email"));
    const mobileIdx = headers.findIndex((h) => h.includes("mobile") || h.includes("phone"));
    const deptIdx = headers.findIndex((h) => h.includes("dept") || h.includes("department"));
    const batchIdx = headers.findIndex((h) => h.includes("batch") || h.includes("year"));
    const eligIdx = headers.findIndex((h) => h.includes("eligib"));

    if (regIdx === -1 || nameIdx === -1) {
      res.status(400).json({ error: "CSV requires 'registration_number' and 'full_name' columns." });
      return;
    }

    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map((c) => c.trim());
      const rawReg = cols[regIdx];
      const fullName = cols[nameIdx];
      if (!rawReg || !fullName) {
        skipped++;
        continue;
      }

      try {
        const normalized = validateRegNumberSyntax(rawReg, campus.reg_number_pattern);
        const digest = hashRegNumber(normalized);
        const masked = maskRegNumber(normalized);
        const email = emailIdx >= 0 && cols[emailIdx] ? cols[emailIdx] : null;
        const mobile = mobileIdx >= 0 && cols[mobileIdx] ? `******${cols[mobileIdx].slice(-4)}` : null;
        const dept = deptIdx >= 0 && cols[deptIdx] ? cols[deptIdx] : null;
        const batch = batchIdx >= 0 && cols[batchIdx] ? Number.parseInt(cols[batchIdx], 10) || null : null;
        const elig = eligIdx >= 0 && cols[eligIdx] ? cols[eligIdx].toUpperCase() : "ELIGIBLE";

        const existing = db
          .prepare(`SELECT id FROM student_registry WHERE registration_number_digest = ?`)
          .get(digest) as { id: string } | undefined;

        if (existing) {
          db.prepare(
            `UPDATE student_registry
             SET full_name_official = ?, institutional_email = COALESCE(?, institutional_email),
                 department = COALESCE(?, department), eligibility_status = ?, updated_at = datetime('now')
             WHERE id = ?`
          ).run(fullName, email, dept, elig === "INELIGIBLE" || elig === "GRADUATED" ? elig : "ELIGIBLE", existing.id);
        } else {
          db.prepare(
            `INSERT INTO student_registry
               (id, campus_id, registration_number_digest, registration_number_masked, institutional_email,
                registered_mobile_masked, full_name_official, department, batch_year, eligibility_status, account_status, verification_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INACTIVE', 'UNCLAIMED')`
          ).run(
            generateUuid(),
            campus.id,
            digest,
            masked,
            email,
            mobile,
            fullName,
            dept,
            batch,
            elig === "INELIGIBLE" || elig === "GRADUATED" ? elig : "ELIGIBLE"
          );
        }
        imported++;
      } catch (e) {
        skipped++;
        errors.push(`Row ${i + 1}: ${e instanceof Error ? e.message : "Invalid row"}`);
      }
    }

    logSecurityAudit({
      actorUserId: req.user!.id,
      eventType: "ADMIN_IMPORTED_STUDENT_REGISTRY",
      targetType: "student_registry",
      ipAddress: req.ip,
      metadata: { imported, skipped },
    });

    res.json({ ok: true, imported, skipped, errors: errors.slice(0, 10) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "CSV import failed." });
  }
});

router.get("/student-registry", (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT sr.id, sr.registration_number_masked, sr.full_name_official, sr.institutional_email,
              sr.registered_mobile_masked, sr.department, sr.batch_year, sr.eligibility_status,
              sr.account_status, sr.verification_status, sr.created_at,
              p.id AS profile_id, p.role, p.aurora_verified
       FROM student_registry sr
       LEFT JOIN profiles p ON p.student_registry_id = sr.id
       ORDER BY sr.created_at DESC`
    )
    .all();

  res.json({ students: rows });
});

const statusUpdateSchema = z.object({
  status: z.enum(["PENDING_VERIFICATION", "ACTIVE", "SUSPENDED", "INACTIVE", "REVOKED"]),
  reason: z.string().max(300).optional(),
});

router.patch("/students/:id/status", async (req, res) => {
  try {
    const parsed = statusUpdateSchema.parse(req.body);
    const result = await updateStudentStatusByAdmin({
      adminUserId: req.user!.id,
      registryOrProfileId: req.params.id,
      nextStatus: parsed.status,
      reason: parsed.reason,
      ipAddress: req.ip,
    });
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.message });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Status update failed." });
  }
});

// 2. Escalated Verification Review
router.get("/verifications", (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT vs.*, p.full_name AS owner_name, m.overall_score, m.match_status, lr.title AS lost_title, fr.title AS found_title
       FROM verification_sessions vs
       JOIN profiles p ON p.id = vs.owner_id
       JOIN matches m ON m.id = vs.match_id
       JOIN item_reports lr ON lr.id = m.lost_report_id
       JOIN item_reports fr ON fr.id = m.found_report_id
       ORDER BY vs.created_at DESC LIMIT 50`
    )
    .all();
  res.json({ verifications: rows });
});

router.post("/verifications/:id/resolve", async (req, res) => {
  const { decision, notes } = z
    .object({
      decision: z.enum(["ADMIN_APPROVED", "ADMIN_REJECTED"]),
      notes: z.string().max(500).optional(),
    })
    .parse(req.body);

  const db = getDb();
  const vs = db
    .prepare(`SELECT id, match_id, owner_id FROM verification_sessions WHERE id = ?`)
    .get(req.params.id) as { id: string; match_id: string; owner_id: string } | undefined;

  if (!vs) {
    res.status(404).json({ error: "Verification session not found." });
    return;
  }

  db.prepare(
    `UPDATE verification_sessions SET status = ?, admin_notes = ?, completed_at = datetime('now') WHERE id = ?`
  ).run(decision, notes ?? null, vs.id);

  const nextMatchStatus = decision === "ADMIN_APPROVED" ? "VERIFIED" : "VERIFICATION_FAILED";
  db.prepare(`UPDATE matches SET match_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    nextMatchStatus,
    vs.match_id
  );

  await createNotification({
    userId: vs.owner_id,
    type: decision === "ADMIN_APPROVED" ? "VERIFICATION_SUCCESSFUL" : "VERIFICATION_UNSUCCESSFUL",
    title: decision === "ADMIN_APPROVED" ? "Admin Approved Ownership Claim" : "Admin Rejected Ownership Claim",
    message: notes || `Administrator resolution: ${decision}`,
    relatedMatchId: vs.match_id,
    actionUrl: decision === "ADMIN_APPROVED" ? "/recovery" : `/matches/${vs.match_id}`,
  });

  logSecurityAudit({
    actorUserId: req.user!.id,
    eventType: "ADMIN_RESOLVED_VERIFICATION",
    targetType: "verification_session",
    targetId: vs.id,
    ipAddress: req.ip,
    metadata: { decision },
  });

  res.json({ ok: true, decision });
});

// 3. Audit Logs & System Analytics
router.get("/audit-logs", (_req, res) => {
  const db = getDb();
  const logs = db.prepare(`SELECT * FROM security_audit_logs ORDER BY created_at DESC LIMIT 100`).all();
  res.json({ logs });
});

router.get("/analytics", (_req, res) => {
  const db = getDb();
  const totalReports = (db.prepare(`SELECT COUNT(*) AS c FROM item_reports`).get() as { c: number }).c;
  const lostReports = (db.prepare(`SELECT COUNT(*) AS c FROM item_reports WHERE report_type = 'LOST'`).get() as { c: number }).c;
  const foundReports = (db.prepare(`SELECT COUNT(*) AS c FROM item_reports WHERE report_type = 'FOUND'`).get() as { c: number }).c;
  const totalMatches = (db.prepare(`SELECT COUNT(*) AS c FROM matches`).get() as { c: number }).c;
  const recovered = (db.prepare(`SELECT COUNT(*) AS c FROM item_reports WHERE status = 'RECOVERED'`).get() as { c: number }).c;
  const activeStudents = (
    db.prepare(`SELECT COUNT(*) AS c FROM profiles WHERE account_status = 'ACTIVE' AND role = 'STUDENT'`).get() as { c: number }
  ).c;
  const pendingReview = (
    db.prepare(`SELECT COUNT(*) AS c FROM profiles WHERE account_status = 'PENDING_VERIFICATION'`).get() as { c: number }
  ).c;

  res.json({
    analytics: {
      totalReports,
      lostReports,
      foundReports,
      totalMatches,
      recovered,
      activeStudents,
      pendingReview,
    },
  });
});

// 4. Admin-only Demo Reset
router.post("/demo/reset", async (req, res) => {
  await resetDemoDataset();
  logSecurityAudit({
    actorUserId: req.user!.id,
    eventType: "ADMIN_DEMO_DATASET_RESET",
    ipAddress: req.ip,
  });
  res.json({ ok: true, message: "Demonstration dataset reset and re-investigated." });
});

// 5. Campus Map Editor Endpoints
router.post("/campus/buildings", (req, res) => {
  try {
    const body = z
      .object({
        name: z.string().min(2).max(120),
        code: z.string().max(30).optional(),
        category: z.string().min(2).max(50),
        description: z.string().max(500).optional(),
        centerLat: z.coerce.number().min(-90).max(90),
        centerLng: z.coerce.number().min(-180).max(180),
        locationGeometry: z.unknown().optional(),
        dataSource: z.string().default("admin_survey"),
        verified: z.boolean().default(false),
      })
      .parse(req.body);

    const db = getDb();
    const campus = db.prepare(`SELECT id FROM campuses WHERE code = 'AURORA_BHONGIR'`).get() as { id: string };
    const id = generateUuid();
    const status = body.verified ? "verified" : "pending";

    db.prepare(
      `INSERT INTO campus_buildings
         (id, campus_id, name, code, category, description, center_lat, center_lng, location_geometry, data_source, verification_status, verified, active, created_by, verified_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(
      id,
      campus.id,
      body.name,
      body.code ?? null,
      body.category,
      body.description ?? null,
      body.centerLat,
      body.centerLng,
      body.locationGeometry ? JSON.stringify(body.locationGeometry) : null,
      body.dataSource,
      status,
      body.verified ? 1 : 0,
      req.user!.id,
      body.verified ? req.user!.id : null
    );

    db.prepare(
      `INSERT INTO campus_places (id, campus_id, building_id, name, category, description, latitude, longitude, data_source, verification_status, verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      generateUuid(),
      campus.id,
      id,
      body.name,
      body.category,
      body.description ?? null,
      body.centerLat,
      body.centerLng,
      body.dataSource,
      status,
      body.verified ? 1 : 0
    );

    res.status(201).json({ ok: true, id, verificationStatus: status });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to save building." });
  }
});

router.post("/campus/places", (req, res) => {
  try {
    const body = z
      .object({
        buildingId: z.string().optional().nullable(),
        name: z.string().min(2).max(120),
        category: z.string().min(2).max(50),
        description: z.string().max(400).optional(),
        latitude: z.coerce.number().min(-90).max(90),
        longitude: z.coerce.number().min(-180).max(180),
        dataSource: z.string().default("admin_survey"),
        verified: z.boolean().default(false),
      })
      .parse(req.body);

    const db = getDb();
    const campus = db.prepare(`SELECT id FROM campuses WHERE code = 'AURORA_BHONGIR'`).get() as { id: string };
    const id = generateUuid();
    const status = body.verified ? "verified" : "pending";

    db.prepare(
      `INSERT INTO campus_places
         (id, campus_id, building_id, name, category, description, latitude, longitude, data_source, verification_status, verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      campus.id,
      body.buildingId ?? null,
      body.name,
      body.category,
      body.description ?? null,
      body.latitude,
      body.longitude,
      body.dataSource,
      status,
      body.verified ? 1 : 0
    );

    res.status(201).json({ ok: true, id });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create place." });
  }
});

router.post("/campus/route-editor", (req, res) => {
  try {
    const actionSchema = z.discriminatedUnion("action", [
      z.object({
        action: z.literal("ADD_NODE"),
        label: z.string().min(2).max(100),
        latitude: z.coerce.number(),
        longitude: z.coerce.number(),
        nodeType: z.enum(["ENTRANCE", "INTERSECTION", "GATE", "RAMP", "STAIRS", "LIFT", "QR_CHECKPOINT", "LANDMARK", "INDOOR_CORRIDOR"]),
        buildingId: z.string().optional().nullable(),
        accessible: z.boolean().default(true),
        verified: z.boolean().default(false),
      }),
      z.object({
        action: z.literal("ADD_EDGE"),
        sourceNodeId: z.string(),
        targetNodeId: z.string(),
        pathType: z.enum(["WALKWAY", "ACCESSIBLE_PATH", "RAMP", "STAIRS", "LIFT", "INDOOR_CORRIDOR", "CROSSING"]),
        accessible: z.boolean().default(true),
        restricted: z.boolean().default(false),
        verified: z.boolean().default(false),
      }),
      z.object({
        action: z.literal("TOGGLE_EDGE"),
        edgeId: z.string(),
        restricted: z.boolean().optional(),
        temporarilyClosed: z.boolean().optional(),
        accessible: z.boolean().optional(),
      }),
    ]);

    const body = actionSchema.parse(req.body);
    const db = getDb();
    const campus = db.prepare(`SELECT id FROM campuses WHERE code = 'AURORA_BHONGIR'`).get() as { id: string };

    if (body.action === "ADD_NODE") {
      const id = generateUuid();
      const status = body.verified ? "verified" : "pending";
      db.prepare(
        `INSERT INTO campus_nodes
           (id, campus_id, label, latitude, longitude, node_type, building_id, accessible, data_source, verification_status, verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'admin_survey', ?, ?)`
      ).run(
        id,
        campus.id,
        body.label,
        body.latitude,
        body.longitude,
        body.nodeType,
        body.buildingId ?? null,
        body.accessible ? 1 : 0,
        status,
        body.verified ? 1 : 0
      );
      res.status(201).json({ ok: true, id });
      return;
    }

    if (body.action === "ADD_EDGE") {
      const src = db.prepare(`SELECT latitude, longitude FROM campus_nodes WHERE id = ?`).get(body.sourceNodeId) as
        | { latitude: number; longitude: number }
        | undefined;
      const dst = db.prepare(`SELECT latitude, longitude FROM campus_nodes WHERE id = ?`).get(body.targetNodeId) as
        | { latitude: number; longitude: number }
        | undefined;

      if (!src || !dst) {
        res.status(404).json({ error: "Source or target node not found." });
        return;
      }

      const distanceMeters = Math.max(1, haversineDistanceMeters(src.latitude, src.longitude, dst.latitude, dst.longitude));
      const id = generateUuid();
      const status = body.verified ? "verified" : "pending";

      db.prepare(
        `INSERT INTO campus_edges
           (id, campus_id, source_node_id, target_node_id, distance_meters, path_type, accessible, restricted, temporarily_closed, bidirectional, data_source, verification_status, verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 'admin_survey', ?, ?)`
      ).run(
        id,
        campus.id,
        body.sourceNodeId,
        body.targetNodeId,
        distanceMeters,
        body.pathType,
        body.accessible ? 1 : 0,
        body.restricted ? 1 : 0,
        status,
        body.verified ? 1 : 0
      );
      res.status(201).json({ ok: true, id, distanceMeters });
      return;
    }

    db.prepare(
      `UPDATE campus_edges
       SET restricted = COALESCE(?, restricted),
           temporarily_closed = COALESCE(?, temporarily_closed),
           accessible = COALESCE(?, accessible)
       WHERE id = ?`
    ).run(
      body.restricted === undefined ? null : body.restricted ? 1 : 0,
      body.temporarilyClosed === undefined ? null : body.temporarilyClosed ? 1 : 0,
      body.accessible === undefined ? null : body.accessible ? 1 : 0,
      body.edgeId
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Route editor update failed." });
  }
});

router.post("/campus/geometry", (req, res) => {
  try {
    const geo = z
      .object({
        type: z.literal("FeatureCollection"),
        features: z.array(
          z.object({
            type: z.literal("Feature"),
            properties: z.record(z.unknown()).default({}),
            geometry: z.object({
              type: z.string(),
              coordinates: z.unknown(),
            }),
          })
        ),
      })
      .parse(req.body);

    const db = getDb();
    const campus = db.prepare(`SELECT id FROM campuses WHERE code = 'AURORA_BHONGIR'`).get() as { id: string };
    let importedCount = 0;

    for (const f of geo.features) {
      if (f.geometry.type === "Point") {
        const [lng, lat] = f.geometry.coordinates as [number, number];
        db.prepare(
          `INSERT INTO campus_places (id, campus_id, name, category, description, latitude, longitude, data_source, verification_status, verified)
           VALUES (?, ?, ?, ?, 'Imported GeoJSON feature (pending verification)', ?, ?, 'geojson_import', 'pending', 0)`
        ).run(
          generateUuid(),
          campus.id,
          String(f.properties.name || `Imported Point ${importedCount + 1}`),
          String(f.properties.category || "Landmark"),
          lat,
          lng
        );
        importedCount++;
      } else if (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon") {
        const ring = (f.geometry.coordinates as number[][][])[0];
        const avgLng = ring.reduce((a, p) => a + p[0], 0) / ring.length;
        const avgLat = ring.reduce((a, p) => a + p[1], 0) / ring.length;
        db.prepare(
          `INSERT INTO campus_buildings (id, campus_id, name, category, center_lat, center_lng, location_geometry, data_source, verification_status, verified, active, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'geojson_import', 'pending', 0, 1, ?)`
        ).run(
          generateUuid(),
          campus.id,
          String(f.properties.name || `Imported Building ${importedCount + 1}`),
          String(f.properties.category || "Academic"),
          avgLat,
          avgLng,
          JSON.stringify(f.geometry),
          req.user!.id
        );
        importedCount++;
      }
    }

    res.json({ ok: true, importedCount, message: "GeoJSON features imported as pending survey items." });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Invalid GeoJSON FeatureCollection." });
  }
});

router.post("/campus/verify", (req, res) => {
  try {
    const body = z
      .object({
        targetType: z.enum(["building", "place", "node", "edge", "all_pending"]),
        targetId: z.string().optional(),
      })
      .parse(req.body);

    const db = getDb();
    if (body.targetType === "all_pending") {
      db.prepare(`UPDATE campus_buildings SET verified = 1, verification_status = 'verified', verified_by = ? WHERE verification_status = 'pending'`).run(req.user!.id);
      db.prepare(`UPDATE campus_places SET verified = 1, verification_status = 'verified' WHERE verification_status = 'pending'`).run();
      db.prepare(`UPDATE campus_nodes SET verified = 1, verification_status = 'verified' WHERE verification_status = 'pending'`).run();
      db.prepare(`UPDATE campus_edges SET verified = 1, verification_status = 'verified' WHERE verification_status = 'pending'`).run();
    } else if (body.targetId) {
      const tableMap = {
        building: "campus_buildings",
        place: "campus_places",
        node: "campus_nodes",
        edge: "campus_edges",
      };
      const table = tableMap[body.targetType];
      db.prepare(`UPDATE ${table} SET verified = 1, verification_status = 'verified' WHERE id = ?`).run(body.targetId);
    }

    logSecurityAudit({
      actorUserId: req.user!.id,
      eventType: "ADMIN_VERIFIED_CAMPUS_DATA",
      targetType: body.targetType,
      targetId: body.targetId,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Campus verification failed." });
  }
});

router.post("/campus/floorplans", upload.single("floorplan"), async (req, res) => {
  try {
    const body = z
      .object({
        buildingId: z.string(),
        floorName: z.string().min(1).max(60),
        floorLevel: z.coerce.number().int(),
        calibrationBounds: z.string().optional(),
      })
      .parse(req.body);

    let floorPlanPath: string | null = null;
    if (req.file) {
      const stored = await processAndStoreItemImage(req.file.buffer, req.file.mimetype, "floorplans");
      floorPlanPath = stored.imagePath;
    }

    const db = getDb();
    const id = generateUuid();
    db.prepare(
      `INSERT INTO campus_floors (id, building_id, floor_name, floor_level, floor_plan_path, calibration_bounds, verification_status, verified)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', 0)`
    ).run(id, body.buildingId, body.floorName, body.floorLevel, floorPlanPath, body.calibrationBounds ?? null);

    res.status(201).json({ ok: true, id, floorPlanPath });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Floor plan upload failed." });
  }
});

router.post("/campus/qr-checkpoints", (req, res) => {
  try {
    const body = z
      .object({
        nodeId: z.string(),
        label: z.string().min(2).max(100),
        token: z.string().min(6).max(100),
      })
      .parse(req.body);

    const db = getDb();
    const id = generateUuid();
    db.prepare(`INSERT INTO campus_qr_checkpoints (id, node_id, label, token_hash, active) VALUES (?, ?, ?, ?, 1)`).run(
      id,
      body.nodeId,
      body.label,
      hashQrToken(body.token)
    );
    res.status(201).json({ ok: true, id, label: body.label });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create QR checkpoint." });
  }
});

export default router;
