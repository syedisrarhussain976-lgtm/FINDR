import { Router } from "express";
import { z } from "zod";
import { getDb } from "../db/database.js";
import { requireAuth } from "../middleware/authMiddleware.js";
import { calculateCampusRoute } from "../services/campusRoutingService.js";
import { hashQrToken } from "../utils/crypto.js";

const router = Router();

router.get("/info", requireAuth, (_req, res) => {
  const db = getDb();
  const campus = db.prepare(`SELECT * FROM campuses WHERE code = 'AURORA_BHONGIR'`).get();
  const verifiedBuildingsCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM campus_buildings WHERE verified = 1`).get() as { c: number }
  ).c;
  const verifiedEdgesCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM campus_edges WHERE verified = 1`).get() as { c: number }
  ).c;

  res.json({
    campus,
    surveyStatus: {
      hasVerifiedCampusGraph: verifiedBuildingsCount > 0 && verifiedEdgesCount > 0,
      verifiedBuildingsCount,
      verifiedEdgesCount,
    },
  });
});

router.get("/buildings", requireAuth, (req, res) => {
  const db = getDb();
  const includeDemo = req.query.includeDemo !== "false";
  const rows = includeDemo
    ? db.prepare(`SELECT * FROM campus_buildings WHERE active = 1 ORDER BY verified DESC, name ASC`).all()
    : db.prepare(`SELECT * FROM campus_buildings WHERE active = 1 AND verified = 1 ORDER BY name ASC`).all();
  res.json({ buildings: rows });
});

router.get("/places", requireAuth, (req, res) => {
  const db = getDb();
  const includeDemo = req.query.includeDemo !== "false";
  const rows = includeDemo
    ? db.prepare(`SELECT * FROM campus_places ORDER BY verified DESC, name ASC`).all()
    : db.prepare(`SELECT * FROM campus_places WHERE verified = 1 ORDER BY name ASC`).all();
  res.json({ places: rows });
});

router.get("/floors", requireAuth, (req, res) => {
  const db = getDb();
  const buildingId = req.query.buildingId as string | undefined;
  const rows = buildingId
    ? db.prepare(`SELECT * FROM campus_floors WHERE building_id = ? ORDER BY floor_level ASC`).all(buildingId)
    : db.prepare(`SELECT * FROM campus_floors ORDER BY floor_level ASC`).all();
  res.json({ floors: rows });
});

router.get("/nodes", requireAuth, (req, res) => {
  const db = getDb();
  const includeDemo = req.query.includeDemo !== "false";
  const rows = includeDemo
    ? db.prepare(`SELECT * FROM campus_nodes`).all()
    : db.prepare(`SELECT * FROM campus_nodes WHERE verified = 1`).all();
  res.json({ nodes: rows });
});

router.get("/edges", requireAuth, (req, res) => {
  const db = getDb();
  const includeDemo = req.query.includeDemo !== "false";
  const rows = includeDemo
    ? db.prepare(`SELECT * FROM campus_edges`).all()
    : db.prepare(`SELECT * FROM campus_edges WHERE verified = 1`).all();
  res.json({ edges: rows });
});

router.get("/geometry", requireAuth, (req, res) => {
  const db = getDb();
  const includeDemo = req.query.includeDemo !== "false";
  const filterSql = includeDemo ? "" : "WHERE verified = 1";

  const buildings = db.prepare(`SELECT * FROM campus_buildings ${filterSql}`).all() as Array<Record<string, unknown>>;
  const nodes = db.prepare(`SELECT * FROM campus_nodes ${filterSql}`).all() as Array<Record<string, unknown>>;
  const edges = db.prepare(`SELECT * FROM campus_edges ${filterSql}`).all() as Array<Record<string, unknown>>;

  const nodeLookup = new Map(nodes.map((n) => [String(n.id), n]));
  const features: Array<Record<string, unknown>> = [];

  for (const b of buildings) {
    if (b.location_geometry) {
      features.push({
        type: "Feature",
        properties: {
          featureType: "building",
          id: b.id,
          name: b.name,
          category: b.category,
          verification_status: b.verification_status,
          verified: Boolean(b.verified),
        },
        geometry: JSON.parse(String(b.location_geometry)),
      });
    } else {
      features.push({
        type: "Feature",
        properties: {
          featureType: "building_pin",
          id: b.id,
          name: b.name,
          category: b.category,
          verification_status: b.verification_status,
          verified: Boolean(b.verified),
        },
        geometry: { type: "Point", coordinates: [b.center_lng, b.center_lat] },
      });
    }
  }

  for (const e of edges) {
    const src = nodeLookup.get(String(e.source_node_id));
    const dst = nodeLookup.get(String(e.target_node_id));
    if (!src || !dst) continue;
    features.push({
      type: "Feature",
      properties: {
        featureType: "path",
        id: e.id,
        path_type: e.path_type,
        distance_meters: e.distance_meters,
        accessible: Boolean(e.accessible),
        restricted: Boolean(e.restricted),
        temporarily_closed: Boolean(e.temporarily_closed),
        verification_status: e.verification_status,
        verified: Boolean(e.verified),
      },
      geometry: {
        type: "LineString",
        coordinates: [
          [src.longitude, src.latitude],
          [dst.longitude, dst.latitude],
        ],
      },
    });
  }

  res.json({
    type: "FeatureCollection",
    metadata: {
      campus: "Aurora University, Bhongir Campus",
      exportedAt: new Date().toISOString(),
    },
    features,
  });
});

const routeRequestSchema = z.object({
  originLat: z.coerce.number().min(-90).max(90),
  originLng: z.coerce.number().min(-180).max(180),
  destinationLat: z.coerce.number().min(-90).max(90).optional(),
  destinationLng: z.coerce.number().min(-180).max(180).optional(),
  destinationNodeId: z.string().optional(),
  destinationPlaceId: z.string().optional(),
  accessibleOnly: z.boolean().optional().default(false),
  includeDemoData: z.boolean().optional().default(true),
});

router.post("/route", requireAuth, (req, res) => {
  try {
    const parsed = routeRequestSchema.parse(req.body);
    const result = calculateCampusRoute(parsed);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Invalid routing request." });
  }
});

const qrSchema = z.object({
  token: z.string().min(4).max(120),
});

router.post("/qr-checkin", requireAuth, (req, res) => {
  try {
    const parsed = qrSchema.parse(req.body);
    const db = getDb();
    const tokenHash = hashQrToken(parsed.token);

    const checkpoint = db
      .prepare(
        `SELECT q.id, q.label, q.active, n.id AS node_id, n.latitude, n.longitude, n.node_type, n.building_id, n.floor_id, n.verification_status
         FROM campus_qr_checkpoints q
         JOIN campus_nodes n ON n.id = q.node_id
         WHERE q.token_hash = ? AND q.active = 1`
      )
      .get(tokenHash) as Record<string, unknown> | undefined;

    if (!checkpoint) {
      res.status(404).json({ error: "Invalid or inactive campus QR checkpoint." });
      return;
    }

    res.json({
      ok: true,
      checkpoint,
      message: `Mapped indoor/campus position updated to '${checkpoint.label}'.`,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Invalid QR check-in payload." });
  }
});

export default router;
