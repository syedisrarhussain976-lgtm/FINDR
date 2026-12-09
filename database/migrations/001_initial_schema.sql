-- ============================================================================
-- FINDR — The Lost & Found Detective
-- Migration 001: Core PostgreSQL + pgvector Schema (Supabase Compatible)
-- Campus: Aurora University, Bhongir Campus, Yadadri Bhuvanagiri, Telangana
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- Enumerated types
DO $$ BEGIN
  CREATE TYPE account_status_enum AS ENUM (
    'PENDING_VERIFICATION',
    'ACTIVE',
    'SUSPENDED',
    'INACTIVE',
    'REVOKED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE user_role_enum AS ENUM ('STUDENT', 'ADMIN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE report_type_enum AS ENUM ('LOST', 'FOUND');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE report_status_enum AS ENUM (
    'OPEN',
    'PROCESSING',
    'POTENTIAL_MATCH',
    'VERIFICATION_PENDING',
    'VERIFIED',
    'HANDOVER_PENDING',
    'RECOVERED',
    'CLOSED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE map_verification_status_enum AS ENUM (
    'verified',
    'pending',
    'demonstration_only'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 1. CAMPUSES (Multi-campus ready, seeded with Aurora Bhongir)
-- ============================================================================
CREATE TABLE IF NOT EXISTS campuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  district TEXT NOT NULL,
  state TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'India',
  pin_code TEXT,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  boundary_geojson JSONB,
  boundary_verified BOOLEAN NOT NULL DEFAULT FALSE,
  reg_number_pattern TEXT NOT NULL DEFAULT '^[A-Z0-9]{6,20}$',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. STUDENT REGISTRY (Protected — never exposed to ordinary users)
-- ============================================================================
CREATE TABLE IF NOT EXISTS student_registry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  registration_number_digest TEXT UNIQUE NOT NULL,
  registration_number_masked TEXT NOT NULL,
  registration_number_encrypted TEXT,
  institutional_email TEXT,
  registered_mobile_masked TEXT,
  full_name_official TEXT NOT NULL,
  department TEXT,
  batch_year INTEGER,
  eligibility_status TEXT NOT NULL DEFAULT 'ELIGIBLE' CHECK (eligibility_status IN ('ELIGIBLE', 'INELIGIBLE', 'GRADUATED')),
  account_status account_status_enum NOT NULL DEFAULT 'INACTIVE',
  verification_status TEXT NOT NULL DEFAULT 'UNCLAIMED' CHECK (verification_status IN ('UNCLAIMED', 'OTP_PENDING', 'ADMIN_PENDING', 'VERIFIED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_registry_digest ON student_registry(registration_number_digest);

-- ============================================================================
-- 3. PROFILES (Linked 1:1 with auth.users in Supabase)
-- ============================================================================
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY,
  campus_id UUID REFERENCES campuses(id) ON DELETE SET NULL,
  student_registry_id UUID UNIQUE REFERENCES student_registry(id) ON DELETE RESTRICT,
  role user_role_enum NOT NULL DEFAULT 'STUDENT',
  user_category TEXT NOT NULL DEFAULT 'STUDENT' CHECK (user_category IN ('STUDENT', 'STAFF', 'FACULTY', 'VISITOR', 'SECURITY', 'VENDOR', 'OTHER')),
  access_code TEXT UNIQUE,
  full_name TEXT NOT NULL,
  full_name_normalized TEXT,
  institutional_email TEXT,
  avatar_url TEXT,
  account_status account_status_enum NOT NULL DEFAULT 'PENDING_VERIFICATION',
  aurora_verified BOOLEAN NOT NULL DEFAULT FALSE,
  password_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. OTP & VERIFICATION TOKENS (Auth verification & password reset)
-- ============================================================================
CREATE TABLE IF NOT EXISTS auth_otps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_registry_id UUID REFERENCES student_registry(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('REGISTRATION', 'LOGIN_OTP', 'PASSWORD_RESET')),
  otp_hash TEXT NOT NULL,
  delivery_channel TEXT NOT NULL CHECK (delivery_channel IN ('EMAIL', 'MOBILE', 'ADMIN_REVIEW')),
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. CAMPUS MAP ARCHITECTURE
-- ============================================================================
CREATE TABLE IF NOT EXISTS campus_buildings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT,
  category TEXT NOT NULL,
  description TEXT,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  location_geometry JSONB,
  entrance_node_id UUID,
  data_source TEXT NOT NULL DEFAULT 'pending_survey',
  verification_status map_verification_status_enum NOT NULL DEFAULT 'pending',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  verified_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS campus_floors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id UUID NOT NULL REFERENCES campus_buildings(id) ON DELETE CASCADE,
  floor_name TEXT NOT NULL,
  floor_level INTEGER NOT NULL,
  floor_plan_path TEXT,
  floor_geometry JSONB,
  calibration_bounds JSONB,
  verification_status map_verification_status_enum NOT NULL DEFAULT 'pending',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS campus_places (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  building_id UUID REFERENCES campus_buildings(id) ON DELETE SET NULL,
  floor_id UUID REFERENCES campus_floors(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  data_source TEXT NOT NULL DEFAULT 'pending_survey',
  verification_status map_verification_status_enum NOT NULL DEFAULT 'pending',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS campus_nodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  label TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  node_type TEXT NOT NULL CHECK (node_type IN (
    'ENTRANCE', 'INTERSECTION', 'GATE', 'RAMP', 'STAIRS', 'LIFT', 'QR_CHECKPOINT', 'LANDMARK', 'INDOOR_CORRIDOR'
  )),
  building_id UUID REFERENCES campus_buildings(id) ON DELETE SET NULL,
  floor_id UUID REFERENCES campus_floors(id) ON DELETE SET NULL,
  accessible BOOLEAN NOT NULL DEFAULT TRUE,
  data_source TEXT NOT NULL DEFAULT 'pending_survey',
  verification_status map_verification_status_enum NOT NULL DEFAULT 'pending',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS campus_edges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id UUID REFERENCES campuses(id) ON DELETE CASCADE,
  source_node_id UUID NOT NULL REFERENCES campus_nodes(id) ON DELETE CASCADE,
  target_node_id UUID NOT NULL REFERENCES campus_nodes(id) ON DELETE CASCADE,
  distance_meters DOUBLE PRECISION NOT NULL CHECK (distance_meters >= 0),
  path_type TEXT NOT NULL CHECK (path_type IN (
    'WALKWAY', 'ACCESSIBLE_PATH', 'RAMP', 'STAIRS', 'LIFT', 'INDOOR_CORRIDOR', 'CROSSING'
  )),
  accessible BOOLEAN NOT NULL DEFAULT TRUE,
  restricted BOOLEAN NOT NULL DEFAULT FALSE,
  temporarily_closed BOOLEAN NOT NULL DEFAULT FALSE,
  bidirectional BOOLEAN NOT NULL DEFAULT TRUE,
  data_source TEXT NOT NULL DEFAULT 'pending_survey',
  verification_status map_verification_status_enum NOT NULL DEFAULT 'pending',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (source_node_id <> target_node_id)
);

CREATE TABLE IF NOT EXISTS campus_qr_checkpoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id UUID NOT NULL REFERENCES campus_nodes(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. ITEM REPORTS (Lost & Found)
-- ============================================================================
CREATE TABLE IF NOT EXISTS item_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  campus_id UUID REFERENCES campuses(id) ON DELETE SET NULL,
  report_type report_type_enum NOT NULL,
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
  ai_analysis JSONB,
  ai_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (ai_status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FALLBACK', 'FAILED')),
  ai_error TEXT,
  description_embedding VECTOR(768),
  image_embedding VECTOR(768),
  campus_place_id UUID REFERENCES campus_places(id) ON DELETE SET NULL,
  area_label TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  event_timestamp TIMESTAMPTZ NOT NULL,
  item_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  status report_status_enum NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_item_reports_type_status ON item_reports(report_type, status);
CREATE INDEX IF NOT EXISTS idx_item_reports_user_id ON item_reports(user_id);
CREATE INDEX IF NOT EXISTS idx_item_reports_event_ts ON item_reports(event_timestamp DESC);

-- Separate table for Private Ownership Verification Secrets (never joined to public views)
CREATE TABLE IF NOT EXISTS report_private_secrets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID UNIQUE NOT NULL REFERENCES item_reports(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  private_question TEXT NOT NULL,
  private_answer_hash TEXT NOT NULL,
  private_answer_salt TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. MATCHES
-- ============================================================================
CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lost_report_id UUID NOT NULL REFERENCES item_reports(id) ON DELETE CASCADE,
  found_report_id UUID NOT NULL REFERENCES item_reports(id) ON DELETE CASCADE,
  visual_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  description_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  location_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  time_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  overall_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  confidence_tier TEXT NOT NULL CHECK (confidence_tier IN ('HIGH', 'MEDIUM', 'LOW')),
  evidence_explanation JSONB NOT NULL,
  match_status TEXT NOT NULL DEFAULT 'CANDIDATE' CHECK (match_status IN (
    'CANDIDATE',
    'CLAIM_INITIATED',
    'VERIFICATION_PENDING',
    'VERIFIED',
    'VERIFICATION_FAILED',
    'ADMIN_REVIEW',
    'HANDOVER_PROPOSED',
    'HANDOVER_CONFIRMED',
    'RECOVERED',
    'DISMISSED'
  )),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lost_report_id, found_report_id),
  CHECK (lost_report_id <> found_report_id)
);

CREATE INDEX IF NOT EXISTS idx_matches_score ON matches(overall_score DESC);
CREATE INDEX IF NOT EXISTS idx_matches_lost ON matches(lost_report_id);
CREATE INDEX IF NOT EXISTS idx_matches_found ON matches(found_report_id);

-- ============================================================================
-- 8. VERIFICATION SESSIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS verification_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  prompt_question TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN (
    'PENDING', 'PASSED', 'FAILED_COOLDOWN', 'ADMIN_REVIEW', 'ADMIN_APPROVED', 'ADMIN_REJECTED'
  )),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  cooldown_until TIMESTAMPTZ,
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- ============================================================================
-- 9. NOTIFICATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  related_match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  related_report_id UUID REFERENCES item_reports(id) ON DELETE SET NULL,
  action_url TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, read_at);

-- ============================================================================
-- 10. HANDOVER REQUESTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS handover_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID UNIQUE NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  finder_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  proposed_place_id UUID REFERENCES campus_places(id) ON DELETE SET NULL,
  proposed_place_name TEXT,
  proposed_lat DOUBLE PRECISION,
  proposed_lng DOUBLE PRECISION,
  proposed_time TIMESTAMPTZ,
  finder_confirmed_available BOOLEAN NOT NULL DEFAULT FALSE,
  owner_confirmed_handover BOOLEAN NOT NULL DEFAULT FALSE,
  finder_confirmed_handover BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN (
    'REQUESTED', 'AVAILABILITY_CONFIRMED', 'LOCATION_PROPOSED', 'SCHEDULED', 'COMPLETED', 'CANCELLED'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- ============================================================================
-- 11. AGENT ACTIVITY & SECURITY AUDIT LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS agent_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  report_id UUID REFERENCES item_reports(id) ON DELETE SET NULL,
  agent_name TEXT NOT NULL,
  action TEXT NOT NULL,
  result JSONB,
  execution_status TEXT NOT NULL CHECK (execution_status IN ('STARTED', 'SUCCEEDED', 'FALLBACK', 'FAILED', 'SKIPPED')),
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS security_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  ip_address TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
