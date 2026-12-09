import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { getDb, getUploadsRoot } from "./database.js";
import {
  generateUuid,
  hashPassword,
  hashPrivateAnswer,
  hashQrToken,
  hashRegNumber,
  maskRegNumber,
} from "../utils/crypto.js";
import { runAutonomousInvestigation } from "../orchestrator/investigationOrchestrator.js";

const AURORA_CAMPUS_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_PROFILE_ID = "22222222-2222-4222-8222-222222222001";
const DEMO_LOST_USER_ID = "22222222-2222-4222-8222-222222222002";
const DEMO_FOUND_USER_ID = "22222222-2222-4222-8222-222222222003";

async function createDemoItemPhoto(filename: string, bgColor: { r: number; g: number; b: number }, label: string): Promise<string> {
  const targetDir = path.join(getUploadsRoot(), "items");
  fs.mkdirSync(targetDir, { recursive: true });
  const filePath = path.join(targetDir, filename);

  // Create clean realistic visual card SVG rendered to JPEG via sharp
  const svg = `
    <svg width="640" height="480" xmlns="http://www.w3.org/2000/svg">
      <rect width="640" height="480" fill="#1e2430"/>
      <rect x="140" y="110" width="360" height="240" rx="22" fill="rgb(${bgColor.r},${bgColor.g},${bgColor.b})" stroke="#64748b" stroke-width="4"/>
      <line x1="160" y1="130" x2="480" y2="130" stroke="#475569" stroke-dasharray="8 6" stroke-width="2"/>
      <line x1="160" y1="330" x2="480" y2="330" stroke="#475569" stroke-dasharray="8 6" stroke-width="2"/>
      <rect x="405" y="195" width="70" height="65" rx="8" fill="#334155" stroke="#94a3b8" stroke-width="2"/>
      <text x="320" y="415" font-family="Arial, sans-serif" font-size="18" fill="#cbd5e1" text-anchor="middle">${label}</text>
    </svg>
  `;

  await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toFile(filePath);
  return `/uploads/items/${filename}`;
}

export async function ensureInitialSeed(): Promise<void> {
  const db = getDb();
  const campusExists = db.prepare(`SELECT id FROM campuses WHERE code = 'AURORA_BHONGIR'`).get();
  if (campusExists) return;

  await seedFullPlatform({ resetDemoOnly: false });
}

export async function resetDemoDataset(): Promise<void> {
  await seedFullPlatform({ resetDemoOnly: true });
}

async function seedFullPlatform(opts: { resetDemoOnly: boolean }): Promise<void> {
  const db = getDb();

  if (opts.resetDemoOnly) {
    db.prepare(`DELETE FROM matches WHERE is_demo = 1`).run();
    db.prepare(`DELETE FROM item_reports WHERE is_demo = 1`).run();
    db.prepare(`DELETE FROM agent_activity_logs WHERE report_id IS NULL AND match_id IS NULL`).run();
  }

  // 1. Seed Aurora University Bhongir Campus (provisional coordinates, boundary_verified = 0)
  db.prepare(
    `INSERT OR IGNORE INTO campuses (id, code, name, city, district, state, country, pin_code, center_lat, center_lng, boundary_verified, reg_number_pattern, timezone)
     VALUES (?, 'AURORA_BHONGIR', 'Aurora Deemed University, Bhuvanagiri (Bhongir Campus)', 'Bhongir', 'Yadadri Bhuvanagiri', 'Telangana', 'India', '508116', 17.5390768, 78.9169954, 1, '^\\d{2,3}U\\d[A-Z]\\d{4}$', 'Asia/Kolkata')`
  ).run(AURORA_CAMPUS_ID);

  // 2. Official Student Registry Seed Entries
  const registrySeeds = [
    {
      regId: "33333333-3333-4333-8333-333333333001",
      regNo: "252U1R0001",
      name: "Dr. Kavitha Rao (Campus Admin)",
      email: "kavitha.admin@aurora.edu.in",
      mobile: "******9001",
      dept: "Administration",
      batch: 2025,
      eligibility: "ELIGIBLE",
      status: "ACTIVE",
      verStatus: "VERIFIED",
      profileId: ADMIN_PROFILE_ID,
      role: "ADMIN",
      pass: "AuroraAdmin@2026",
    },
    {
      regId: "33333333-3333-4333-8333-333333333002",
      regNo: "252U1R1235",
      name: "Syed Israr Huusain",
      email: "252u1r1235@aurora.edu.in",
      mobile: "******1235",
      dept: "CSE (AI & ML)",
      batch: 2025,
      eligibility: "ELIGIBLE",
      status: "ACTIVE",
      verStatus: "VERIFIED",
      profileId: DEMO_LOST_USER_ID,
      role: "STUDENT",
      pass: "AuroraStudent@2026",
    },
    {
      regId: "33333333-3333-4333-8333-333333333003",
      regNo: "252U1R1248",
      name: "Priya Reddy",
      email: "252u1r1248@aurora.edu.in",
      mobile: "******1248",
      dept: "ECE",
      batch: 2025,
      eligibility: "ELIGIBLE",
      status: "ACTIVE",
      verStatus: "VERIFIED",
      profileId: DEMO_FOUND_USER_ID,
      role: "STUDENT",
      pass: "AuroraStudent@2026",
    },
    {
      regId: "33333333-3333-4333-8333-333333333004",
      regNo: "252U1R1300",
      name: "Rohan Verma",
      email: "252u1r1300@aurora.edu.in",
      mobile: "******1300",
      dept: "CSE",
      batch: 2025,
      eligibility: "ELIGIBLE",
      status: "INACTIVE",
      verStatus: "UNCLAIMED",
      profileId: null,
      role: "STUDENT",
      pass: null,
    },
    {
      regId: "33333333-3333-4333-8333-333333333005",
      regNo: "252U1R1301",
      name: "Sneha Nair",
      email: null,
      mobile: null,
      dept: "IT",
      batch: 2025,
      eligibility: "ELIGIBLE",
      status: "INACTIVE",
      verStatus: "UNCLAIMED",
      profileId: null,
      role: "STUDENT",
      pass: null,
    },
    {
      regId: "33333333-3333-4333-8333-333333333006",
      regNo: "252U1R9998",
      name: "Suspended Test Account",
      email: "suspended@aurora.edu.in",
      mobile: null,
      dept: "MECH",
      batch: 2024,
      eligibility: "ELIGIBLE",
      status: "SUSPENDED",
      verStatus: "VERIFIED",
      profileId: "22222222-2222-4222-8222-222222222004",
      role: "STUDENT",
      pass: "AuroraStudent@2026",
    },
    {
      regId: "33333333-3333-4333-8333-333333333007",
      regNo: "252U1R9999",
      name: "Revoked Test Account",
      email: "revoked@aurora.edu.in",
      mobile: null,
      dept: "CIVIL",
      batch: 2023,
      eligibility: "INELIGIBLE",
      status: "REVOKED",
      verStatus: "VERIFIED",
      profileId: "22222222-2222-4222-8222-222222222005",
      role: "STUDENT",
      pass: "AuroraStudent@2026",
    },
  ];

  for (const s of registrySeeds) {
    db.prepare(
      `INSERT OR IGNORE INTO student_registry
         (id, campus_id, registration_number_digest, registration_number_masked, institutional_email, registered_mobile_masked,
          full_name_official, department, batch_year, eligibility_status, account_status, verification_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      s.regId,
      AURORA_CAMPUS_ID,
      hashRegNumber(s.regNo),
      maskRegNumber(s.regNo),
      s.email,
      s.mobile,
      s.name,
      s.dept,
      s.batch,
      s.eligibility,
      s.status,
      s.verStatus
    );

    if (s.profileId && s.pass) {
      db.prepare(
        `INSERT OR IGNORE INTO profiles
           (id, campus_id, student_registry_id, role, full_name, institutional_email, account_status, aurora_verified, password_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        s.profileId,
        AURORA_CAMPUS_ID,
        s.regId,
        s.role,
        s.name,
        s.email,
        s.status,
        s.status === "ACTIVE" ? 1 : 0,
        hashPassword(s.pass)
      );
    }
  }

  // 3. Seed Official Google Maps Reference Building + Clearly Labelled Demonstration Campus Graph
  const demoBuildings = [
    { id: "44444444-4444-4444-8444-444444444001", name: "AEC College Rte Entry (Demo)", code: "GATE-1", cat: "Gate", lat: 17.53825, lng: 78.91785, verified: 0 },
    { id: "44444444-4444-4444-8444-444444444002", name: "Aurora Deemed University, Bhuvanagiri", code: "MAIN", cat: "Academic", lat: 17.5390768, lng: 78.9169954, verified: 1 },
    { id: "44444444-4444-4444-8444-444444444003", name: "Central Library Wing (Demo)", code: "LIB", cat: "Library", lat: 17.53928, lng: 78.91635, verified: 0 },
    { id: "44444444-4444-4444-8444-444444444004", name: "Campus Cafeteria & Quad (Demo)", code: "CAFE", cat: "Cafeteria", lat: 17.53915, lng: 78.91765, verified: 0 },
    { id: "44444444-4444-4444-8444-444444444005", name: "North Campus Road / Labs (Demo)", code: "LABS", cat: "Laboratory", lat: 17.53965, lng: 78.91775, verified: 0 },
    { id: "44444444-4444-4444-8444-444444444006", name: "Aroura College Trail Way (Demo)", code: "TRAIL", cat: "Pathway", lat: 17.53835, lng: 78.91675, verified: 0 },
  ];

  for (const b of demoBuildings) {
    const status = b.verified ? "verified" : "demonstration_only";
    const source = b.verified ? "google_maps_reference" : "demonstration_only";
    const desc = b.verified
      ? "Aurora Deemed University, Bhuvanagiri official Google Maps reference location (17.5390768, 78.9169954)."
      : "Demonstration-only campus node aligned to Aurora Bhuvanagiri coordinates pending physical GPS walk survey.";
    db.prepare(
      `INSERT OR IGNORE INTO campus_buildings
         (id, campus_id, name, code, category, description, center_lat, center_lng, data_source, verification_status, verified, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(b.id, AURORA_CAMPUS_ID, b.name, b.code, b.cat, desc, b.lat, b.lng, source, status, b.verified);

    db.prepare(
      `INSERT OR IGNORE INTO campus_places
         (id, campus_id, building_id, name, category, description, latitude, longitude, data_source, verification_status, verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(b.id, AURORA_CAMPUS_ID, b.id, b.name, b.cat, desc, b.lat, b.lng, source, status, b.verified);
  }

  const demoNodes = [
    { id: "55555555-5555-4555-8555-555555555001", label: "AEC College Rte Gate", lat: 17.53825, lng: 78.91785, type: "GATE", bId: "44444444-4444-4444-8444-444444444001", acc: 1 },
    { id: "55555555-5555-4555-8555-555555555002", label: "East Quad Road Junction", lat: 17.53885, lng: 78.91755, type: "INTERSECTION", bId: null, acc: 1 },
    { id: "55555555-5555-4555-8555-555555555003", label: "Main Building Ramp", lat: 17.5390768, lng: 78.9169954, type: "RAMP", bId: "44444444-4444-4444-8444-444444444002", acc: 1 },
    { id: "55555555-5555-4555-8555-555555555004", label: "Main Courtyard Stairs", lat: 17.53912, lng: 78.91712, type: "STAIRS", bId: "44444444-4444-4444-8444-444444444002", acc: 0 },
    { id: "55555555-5555-4555-8555-555555555005", label: "Central Library Entrance", lat: 17.53928, lng: 78.91635, type: "QR_CHECKPOINT", bId: "44444444-4444-4444-8444-444444444003", acc: 1 },
    { id: "55555555-5555-4555-8555-555555555006", label: "Cafeteria Plaza", lat: 17.53915, lng: 78.91765, type: "QR_CHECKPOINT", bId: "44444444-4444-4444-8444-444444444004", acc: 1 },
    { id: "55555555-5555-4555-8555-555555555007", label: "North Campus Loop", lat: 17.53965, lng: 78.91775, type: "ENTRANCE", bId: "44444444-4444-4444-8444-444444444005", acc: 1 },
    { id: "55555555-5555-4555-8555-555555555008", label: "Aroura College Trail Way", lat: 17.53835, lng: 78.91675, type: "ENTRANCE", bId: "44444444-4444-4444-8444-444444444006", acc: 1 },
  ];

  for (const n of demoNodes) {
    db.prepare(
      `INSERT OR IGNORE INTO campus_nodes
         (id, campus_id, label, latitude, longitude, node_type, building_id, accessible, data_source, verification_status, verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'demonstration_only', 'demonstration_only', 0)`
    ).run(n.id, AURORA_CAMPUS_ID, n.label, n.lat, n.lng, n.type, n.bId, n.acc);
  }

  // QR Checkpoints for indoor/entrance position fallback
  db.prepare(
    `INSERT OR IGNORE INTO campus_qr_checkpoints (id, node_id, label, token_hash, active)
     VALUES (?, ?, 'Library Entrance QR (Demo)', ?, 1)`
  ).run("66666666-6666-4666-8666-666666666001", "55555555-5555-4555-8555-555555555005", hashQrToken("QR-DEMO-LIB-01"));

  db.prepare(
    `INSERT OR IGNORE INTO campus_qr_checkpoints (id, node_id, label, token_hash, active)
     VALUES (?, ?, 'Cafeteria Desk QR (Demo)', ?, 1)`
  ).run("66666666-6666-4666-8666-666666666002", "55555555-5555-4555-8555-555555555006", hashQrToken("QR-DEMO-CAFE-01"));

  const demoEdges = [
    { id: "77777777-7777-4777-8777-777777777001", s: "55555555-5555-4555-8555-555555555001", t: "55555555-5555-4555-8555-555555555002", d: 78, type: "ACCESSIBLE_PATH", acc: 1, res: 0 },
    { id: "77777777-7777-4777-8777-777777777002", s: "55555555-5555-4555-8555-555555555002", t: "55555555-5555-4555-8555-555555555003", d: 40, type: "RAMP", acc: 1, res: 0 },
    { id: "77777777-7777-4777-8777-777777777003", s: "55555555-5555-4555-8555-555555555002", t: "55555555-5555-4555-8555-555555555004", d: 52, type: "STAIRS", acc: 0, res: 0 },
    { id: "77777777-7777-4777-8777-777777777004", s: "55555555-5555-4555-8555-555555555003", t: "55555555-5555-4555-8555-555555555005", d: 70, type: "ACCESSIBLE_PATH", acc: 1, res: 0 },
    { id: "77777777-7777-4777-8777-777777777005", s: "55555555-5555-4555-8555-555555555004", t: "55555555-5555-4555-8555-555555555005", d: 48, type: "WALKWAY", acc: 1, res: 0 },
    { id: "77777777-7777-4777-8777-777777777006", s: "55555555-5555-4555-8555-555555555002", t: "55555555-5555-4555-8555-555555555006", d: 130, type: "ACCESSIBLE_PATH", acc: 1, res: 0 },
    { id: "77777777-7777-4777-8777-777777777007", s: "55555555-5555-4555-8555-555555555005", t: "55555555-5555-4555-8555-555555555006", d: 92, type: "ACCESSIBLE_PATH", acc: 1, res: 0 },
    { id: "77777777-7777-4777-8777-777777777008", s: "55555555-5555-4555-8555-555555555003", t: "55555555-5555-4555-8555-555555555007", d: 88, type: "ACCESSIBLE_PATH", acc: 1, res: 0 },
    { id: "77777777-7777-4777-8777-777777777009", s: "55555555-5555-4555-8555-555555555005", t: "55555555-5555-4555-8555-555555555008", d: 94, type: "ACCESSIBLE_PATH", acc: 1, res: 0 },
    { id: "77777777-7777-4777-8777-777777777010", s: "55555555-5555-4555-8555-555555555006", t: "55555555-5555-4555-8555-555555555008", d: 145, type: "WALKWAY", acc: 1, res: 0 },
  ];

  for (const e of demoEdges) {
    db.prepare(
      `INSERT OR IGNORE INTO campus_edges
         (id, campus_id, source_node_id, target_node_id, distance_meters, path_type, accessible, restricted, temporarily_closed, bidirectional, data_source, verification_status, verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 'demonstration_only', 'demonstration_only', 0)`
    ).run(e.id, AURORA_CAMPUS_ID, e.s, e.t, e.d, e.type, e.acc, e.res);
  }

  // 4. Clearly Labelled Demo Lost & Found Reports
  const lostImgPath = await createDemoItemPhoto("demo-lost-wallet.jpg", { r: 24, g: 24, b: 27 }, "DEMO LOST: Black Leather Wallet");
  const foundImgPath = await createDemoItemPhoto("demo-found-wallet.jpg", { r: 30, g: 30, b: 36 }, "DEMO FOUND: Dark Bi-Fold Wallet");

  const demoLostId = "88888888-8888-4888-8888-888888888001";
  const demoFoundId = "88888888-8888-4888-8888-888888888002";

  const now = new Date();
  const lostTime = new Date(now.getTime() - 90 * 60000).toISOString();
  const foundTime = new Date(now.getTime() - 63 * 60000).toISOString();

  db.prepare(
    `INSERT OR IGNORE INTO item_reports
       (id, user_id, campus_id, report_type, title, category, description, brand, primary_colour, secondary_colour,
        distinctive_marks, image_path, image_mime_type, campus_place_id, area_label, latitude, longitude, event_timestamp, item_available, is_demo, status)
     VALUES (?, ?, ?, 'LOST', 'Black Leather Wallet [DEMO]', 'Wallet / Purse',
             'Black leather bi-fold wallet lost near the Central Library study tables around 10:15 AM.',
             'WildHorn', 'Black', 'Silver', 'Small metallic clasp on side', ?, 'image/jpeg',
             '44444444-4444-4444-8444-444444444003', 'Central Library Wing (Demo)', 17.53928, 78.91635, ?, 1, 1, 'OPEN')`
  ).run(demoLostId, DEMO_LOST_USER_ID, AURORA_CAMPUS_ID, lostImgPath, lostTime);

  const secret = hashPrivateAnswer("metro card");
  db.prepare(
    `INSERT OR IGNORE INTO report_private_secrets (id, report_id, owner_id, private_question, private_answer_hash, private_answer_salt)
     VALUES (?, ?, ?, 'What transit card is tucked inside the inner flap?', ?, ?)`
  ).run(generateUuid(), demoLostId, DEMO_LOST_USER_ID, secret.hash, secret.salt);

  db.prepare(
    `INSERT OR IGNORE INTO item_reports
       (id, user_id, campus_id, report_type, title, category, description, brand, primary_colour, secondary_colour,
        distinctive_marks, image_path, image_mime_type, campus_place_id, area_label, latitude, longitude, event_timestamp, item_available, is_demo, status)
     VALUES (?, ?, ?, 'FOUND', 'Dark Bi-Fold Purse / Wallet [DEMO]', 'Wallet / Purse',
             'Dark black leather wallet found near Campus Cafeteria counter around 10:42 AM with silver metal corner.',
             'WildHorn', 'Black', 'Dark Grey', 'Silver metal corner edge', ?, 'image/jpeg',
             '44444444-4444-4444-8444-444444444004', 'Campus Cafeteria & Quad (Demo)', 17.53915, 78.91765, ?, 1, 1, 'OPEN')`
  ).run(demoFoundId, DEMO_FOUND_USER_ID, AURORA_CAMPUS_ID, foundImgPath, foundTime);

  // Run the real autonomous 6-agent investigation pipeline on the demo items
  await runAutonomousInvestigation(demoLostId);
  await runAutonomousInvestigation(demoFoundId);
}
