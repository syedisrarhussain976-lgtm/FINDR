import type { DatabaseSync } from "node:sqlite";

export function applySqliteSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS campuses (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      district TEXT NOT NULL,
      state TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'India',
      pin_code TEXT,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      boundary_geojson TEXT,
      boundary_verified INTEGER NOT NULL DEFAULT 0,
      reg_number_pattern TEXT NOT NULL DEFAULT '^[A-Z0-9]{6,20}$',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_registry (
      id TEXT PRIMARY KEY,
      campus_id TEXT REFERENCES campuses(id) ON DELETE CASCADE,
      registration_number_digest TEXT UNIQUE NOT NULL,
      registration_number_masked TEXT NOT NULL,
      institutional_email TEXT,
      registered_mobile_masked TEXT,
      full_name_official TEXT NOT NULL,
      department TEXT,
      batch_year INTEGER,
      eligibility_status TEXT NOT NULL DEFAULT 'ELIGIBLE' CHECK (eligibility_status IN ('ELIGIBLE', 'INELIGIBLE', 'GRADUATED')),
      account_status TEXT NOT NULL DEFAULT 'INACTIVE' CHECK (account_status IN ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'INACTIVE', 'REVOKED')),
      verification_status TEXT NOT NULL DEFAULT 'UNCLAIMED' CHECK (verification_status IN ('UNCLAIMED', 'OTP_PENDING', 'ADMIN_PENDING', 'VERIFIED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_student_registry_digest ON student_registry(registration_number_digest);

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      campus_id TEXT REFERENCES campuses(id) ON DELETE SET NULL,
      student_registry_id TEXT UNIQUE REFERENCES student_registry(id) ON DELETE RESTRICT,
      role TEXT NOT NULL DEFAULT 'STUDENT' CHECK (role IN ('STUDENT', 'ADMIN')),
      user_category TEXT NOT NULL DEFAULT 'STUDENT' CHECK (user_category IN ('STUDENT', 'STAFF', 'FACULTY', 'VISITOR', 'SECURITY', 'VENDOR', 'OTHER')),
      access_code TEXT UNIQUE,
      full_name TEXT NOT NULL,
      full_name_normalized TEXT,
      institutional_email TEXT,
      avatar_url TEXT,
      account_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION' CHECK (account_status IN ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'INACTIVE', 'REVOKED')),
      aurora_verified INTEGER NOT NULL DEFAULT 0,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS auth_otps (
      id TEXT PRIMARY KEY,
      student_registry_id TEXT NOT NULL REFERENCES student_registry(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL CHECK (purpose IN ('REGISTRATION', 'LOGIN_OTP', 'PASSWORD_RESET')),
      otp_hash TEXT NOT NULL,
      delivery_channel TEXT NOT NULL CHECK (delivery_channel IN ('EMAIL', 'MOBILE', 'ADMIN_REVIEW')),
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS campus_buildings (
      id TEXT PRIMARY KEY,
      campus_id TEXT REFERENCES campuses(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      code TEXT,
      category TEXT NOT NULL,
      description TEXT,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      location_geometry TEXT,
      entrance_node_id TEXT,
      data_source TEXT NOT NULL DEFAULT 'pending_survey',
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('verified', 'pending', 'demonstration_only')),
      verified INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      verified_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS campus_floors (
      id TEXT PRIMARY KEY,
      building_id TEXT NOT NULL REFERENCES campus_buildings(id) ON DELETE CASCADE,
      floor_name TEXT NOT NULL,
      floor_level INTEGER NOT NULL,
      floor_plan_path TEXT,
      floor_geometry TEXT,
      calibration_bounds TEXT,
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('verified', 'pending', 'demonstration_only')),
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS campus_places (
      id TEXT PRIMARY KEY,
      campus_id TEXT REFERENCES campuses(id) ON DELETE CASCADE,
      building_id TEXT REFERENCES campus_buildings(id) ON DELETE SET NULL,
      floor_id TEXT REFERENCES campus_floors(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      data_source TEXT NOT NULL DEFAULT 'pending_survey',
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('verified', 'pending', 'demonstration_only')),
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS campus_nodes (
      id TEXT PRIMARY KEY,
      campus_id TEXT REFERENCES campuses(id) ON DELETE CASCADE,
      label TEXT,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      node_type TEXT NOT NULL CHECK (node_type IN ('ENTRANCE', 'INTERSECTION', 'GATE', 'RAMP', 'STAIRS', 'LIFT', 'QR_CHECKPOINT', 'LANDMARK', 'INDOOR_CORRIDOR')),
      building_id TEXT REFERENCES campus_buildings(id) ON DELETE SET NULL,
      floor_id TEXT REFERENCES campus_floors(id) ON DELETE SET NULL,
      accessible INTEGER NOT NULL DEFAULT 1,
      data_source TEXT NOT NULL DEFAULT 'pending_survey',
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('verified', 'pending', 'demonstration_only')),
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS campus_edges (
      id TEXT PRIMARY KEY,
      campus_id TEXT REFERENCES campuses(id) ON DELETE CASCADE,
      source_node_id TEXT NOT NULL REFERENCES campus_nodes(id) ON DELETE CASCADE,
      target_node_id TEXT NOT NULL REFERENCES campus_nodes(id) ON DELETE CASCADE,
      distance_meters REAL NOT NULL CHECK (distance_meters >= 0),
      path_type TEXT NOT NULL CHECK (path_type IN ('WALKWAY', 'ACCESSIBLE_PATH', 'RAMP', 'STAIRS', 'LIFT', 'INDOOR_CORRIDOR', 'CROSSING')),
      accessible INTEGER NOT NULL DEFAULT 1,
      restricted INTEGER NOT NULL DEFAULT 0,
      temporarily_closed INTEGER NOT NULL DEFAULT 0,
      bidirectional INTEGER NOT NULL DEFAULT 1,
      data_source TEXT NOT NULL DEFAULT 'pending_survey',
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('verified', 'pending', 'demonstration_only')),
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (source_node_id <> target_node_id)
    );

    CREATE TABLE IF NOT EXISTS campus_qr_checkpoints (
      id TEXT PRIMARY KEY,
      node_id TEXT NOT NULL REFERENCES campus_nodes(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS item_reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      campus_id TEXT REFERENCES campuses(id) ON DELETE SET NULL,
      report_type TEXT NOT NULL CHECK (report_type IN ('LOST', 'FOUND')),
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      brand TEXT,
      primary_colour TEXT NOT NULL,
      secondary_colour TEXT,
      distinctive_marks TEXT,
      additional_details TEXT,
      image_path TEXT,
      image_mime_type TEXT,
      ai_analysis TEXT,
      ai_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (ai_status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FALLBACK', 'FAILED')),
      ai_error TEXT,
      description_intelligence TEXT,
      description_embedding TEXT,
      image_embedding TEXT,
      campus_place_id TEXT REFERENCES campus_places(id) ON DELETE SET NULL,
      area_label TEXT,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      event_timestamp TEXT NOT NULL,
      item_available INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'PROCESSING', 'POTENTIAL_MATCH', 'VERIFICATION_PENDING', 'VERIFIED', 'HANDOVER_PENDING', 'RECOVERED', 'CLOSED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_item_reports_type_status ON item_reports(report_type, status);
    CREATE INDEX IF NOT EXISTS idx_item_reports_user_id ON item_reports(user_id);

    CREATE TABLE IF NOT EXISTS report_private_secrets (
      id TEXT PRIMARY KEY,
      report_id TEXT UNIQUE NOT NULL REFERENCES item_reports(id) ON DELETE CASCADE,
      owner_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      private_question TEXT NOT NULL,
      private_answer_hash TEXT NOT NULL,
      private_answer_salt TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      lost_report_id TEXT NOT NULL REFERENCES item_reports(id) ON DELETE CASCADE,
      found_report_id TEXT NOT NULL REFERENCES item_reports(id) ON DELETE CASCADE,
      visual_score REAL NOT NULL DEFAULT 0,
      description_score REAL NOT NULL DEFAULT 0,
      location_score REAL NOT NULL DEFAULT 0,
      time_score REAL NOT NULL DEFAULT 0,
      overall_score REAL NOT NULL DEFAULT 0,
      confidence_tier TEXT NOT NULL CHECK (confidence_tier IN ('HIGH', 'MEDIUM', 'LOW')),
      evidence_explanation TEXT NOT NULL,
      match_status TEXT NOT NULL DEFAULT 'CANDIDATE' CHECK (match_status IN (
        'CANDIDATE', 'CLAIM_INITIATED', 'VERIFICATION_PENDING', 'VERIFIED',
        'VERIFICATION_FAILED', 'ADMIN_REVIEW', 'HANDOVER_PROPOSED', 'HANDOVER_CONFIRMED',
        'RECOVERED', 'DISMISSED'
      )),
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (lost_report_id, found_report_id),
      CHECK (lost_report_id <> found_report_id)
    );
    CREATE INDEX IF NOT EXISTS idx_matches_score ON matches(overall_score DESC);

    CREATE TABLE IF NOT EXISTS verification_sessions (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      owner_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      prompt_question TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PASSED', 'FAILED_COOLDOWN', 'ADMIN_REVIEW', 'ADMIN_APPROVED', 'ADMIN_REJECTED')),
      attempt_count INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      cooldown_until TEXT,
      admin_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      related_match_id TEXT REFERENCES matches(id) ON DELETE SET NULL,
      related_report_id TEXT REFERENCES item_reports(id) ON DELETE SET NULL,
      action_url TEXT,
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, read_at);

    CREATE TABLE IF NOT EXISTS handover_requests (
      id TEXT PRIMARY KEY,
      match_id TEXT UNIQUE NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      owner_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      finder_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      proposed_place_id TEXT REFERENCES campus_places(id) ON DELETE SET NULL,
      proposed_place_name TEXT,
      proposed_lat REAL,
      proposed_lng REAL,
      proposed_time TEXT,
      finder_confirmed_available INTEGER NOT NULL DEFAULT 0,
      owner_confirmed_handover INTEGER NOT NULL DEFAULT 0,
      finder_confirmed_handover INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'AVAILABILITY_CONFIRMED', 'LOCATION_PROPOSED', 'SCHEDULED', 'COMPLETED', 'CANCELLED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS agent_activity_logs (
      id TEXT PRIMARY KEY,
      match_id TEXT REFERENCES matches(id) ON DELETE SET NULL,
      report_id TEXT REFERENCES item_reports(id) ON DELETE SET NULL,
      agent_name TEXT NOT NULL,
      action TEXT NOT NULL,
      result TEXT,
      execution_status TEXT NOT NULL CHECK (execution_status IN ('STARTED', 'SUCCEEDED', 'FALLBACK', 'FAILED', 'SKIPPED')),
      duration_ms INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      ip_address TEXT,
      metadata TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stored_media (
      relative_key TEXT PRIMARY KEY,
      mime_type TEXT NOT NULL,
      data BLOB NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe additive column migrations for existing local SQLite DB files
  const cols = db.prepare(`PRAGMA table_info(profiles)`).all() as Array<{ name: string }>;
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has("user_category")) {
    db.exec(`ALTER TABLE profiles ADD COLUMN user_category TEXT NOT NULL DEFAULT 'STUDENT';`);
  }
  if (!colNames.has("access_code")) {
    db.exec(`ALTER TABLE profiles ADD COLUMN access_code TEXT;`);
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_access_code ON profiles(access_code);`);
  }
  if (!colNames.has("full_name_normalized")) {
    db.exec(`ALTER TABLE profiles ADD COLUMN full_name_normalized TEXT;`);
    db.exec(`UPDATE profiles SET full_name_normalized = LOWER(TRIM(full_name)) WHERE full_name_normalized IS NULL;`);
  }
}
