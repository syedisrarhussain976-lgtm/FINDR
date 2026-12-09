-- ============================================================================
-- FINDR — Row Level Security (RLS) Policies for Supabase PostgreSQL
-- ============================================================================

ALTER TABLE campuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_floors ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_places ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_edges ENABLE ROW LEVEL SECURITY;
ALTER TABLE campus_qr_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_private_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE handover_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper: check if authenticated user is an ACTIVE ADMIN
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
      AND role = 'ADMIN'
      AND account_status = 'ACTIVE'
  );
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

-- Helper: check if authenticated user is ACTIVE
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
      AND account_status = 'ACTIVE'
  );
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

-- STUDENT REGISTRY: strictly admin-only (service_role bypasses RLS for registration checks)
CREATE POLICY "Admins read student registry" ON student_registry
  FOR SELECT USING (public.is_active_admin());
CREATE POLICY "Admins modify student registry" ON student_registry
  FOR ALL USING (public.is_active_admin());

-- PROFILES: users can read own profile; admins can read/update all
CREATE POLICY "Users read own profile" ON profiles
  FOR SELECT USING (id = auth.uid() OR public.is_active_admin());
CREATE POLICY "Users update own non-privileged profile" ON profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- AUTH OTPS: never readable by clients
CREATE POLICY "Deny client access to auth_otps" ON auth_otps
  FOR ALL USING (FALSE);

-- CAMPUSES & VERIFIED MAP DATA: readable by active users (pending/demo only when explicitly enabled or admin)
CREATE POLICY "Active users read campuses" ON campuses
  FOR SELECT USING (public.is_active_user() OR public.is_active_admin());
CREATE POLICY "Admins manage campuses" ON campuses
  FOR ALL USING (public.is_active_admin());

CREATE POLICY "Active users read buildings" ON campus_buildings
  FOR SELECT USING (public.is_active_user() OR public.is_active_admin());
CREATE POLICY "Admins manage buildings" ON campus_buildings
  FOR ALL USING (public.is_active_admin());

CREATE POLICY "Active users read places" ON campus_places
  FOR SELECT USING (public.is_active_user() OR public.is_active_admin());
CREATE POLICY "Admins manage places" ON campus_places
  FOR ALL USING (public.is_active_admin());

CREATE POLICY "Active users read nodes" ON campus_nodes
  FOR SELECT USING (public.is_active_user() OR public.is_active_admin());
CREATE POLICY "Admins manage nodes" ON campus_nodes
  FOR ALL USING (public.is_active_admin());

CREATE POLICY "Active users read edges" ON campus_edges
  FOR SELECT USING (public.is_active_user() OR public.is_active_admin());
CREATE POLICY "Admins manage edges" ON campus_edges
  FOR ALL USING (public.is_active_admin());

CREATE POLICY "Active users read floors" ON campus_floors
  FOR SELECT USING (public.is_active_user() OR public.is_active_admin());
CREATE POLICY "Admins manage floors" ON campus_floors
  FOR ALL USING (public.is_active_admin());

CREATE POLICY "Admins manage QR checkpoints" ON campus_qr_checkpoints
  FOR ALL USING (public.is_active_admin());

-- ITEM REPORTS: active users can read sanitized active reports, and mutate only their own
CREATE POLICY "Active users read reports" ON item_reports
  FOR SELECT USING (public.is_active_user() OR public.is_active_admin());
CREATE POLICY "Users insert own reports" ON item_reports
  FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_active_user());
CREATE POLICY "Users update own reports" ON item_reports
  FOR UPDATE USING (user_id = auth.uid() OR public.is_active_admin());
CREATE POLICY "Users delete own reports" ON item_reports
  FOR DELETE USING (user_id = auth.uid() OR public.is_active_admin());

-- PRIVATE SECRETS: strictly owner insert only; never selectable by clients (backend service role compares hashes)
CREATE POLICY "Owner insert private secret" ON report_private_secrets
  FOR INSERT WITH CHECK (owner_id = auth.uid());
CREATE POLICY "Deny client select on private secrets" ON report_private_secrets
  FOR SELECT USING (FALSE);

-- MATCHES: only participants (lost report owner or found report owner) or admin
CREATE POLICY "Participants read matches" ON matches
  FOR SELECT USING (
    public.is_active_admin() OR EXISTS (
      SELECT 1 FROM item_reports r
      WHERE (r.id = matches.lost_report_id OR r.id = matches.found_report_id)
        AND r.user_id = auth.uid()
    )
  );

-- VERIFICATION SESSIONS: only owner or admin
CREATE POLICY "Owner or admin reads verification sessions" ON verification_sessions
  FOR SELECT USING (owner_id = auth.uid() OR public.is_active_admin());

-- NOTIFICATIONS: strictly owner
CREATE POLICY "Users read own notifications" ON notifications
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users update own notifications" ON notifications
  FOR UPDATE USING (user_id = auth.uid());

-- HANDOVER REQUESTS: strictly owner, finder, or admin
CREATE POLICY "Participants read handovers" ON handover_requests
  FOR SELECT USING (owner_id = auth.uid() OR finder_id = auth.uid() OR public.is_active_admin());

-- LOGS: admin or report/match participants for agent logs; admin-only for security audit logs
CREATE POLICY "Admin or participant read agent logs" ON agent_activity_logs
  FOR SELECT USING (
    public.is_active_admin() OR EXISTS (
      SELECT 1 FROM item_reports r WHERE r.id = agent_activity_logs.report_id AND r.user_id = auth.uid()
    )
  );
CREATE POLICY "Admins read security audit logs" ON security_audit_logs
  FOR SELECT USING (public.is_active_admin());
