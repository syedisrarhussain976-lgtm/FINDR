-- ============================================================================
-- FINDR — Seed 003: Aurora University Bhongir Campus Reference
-- NOTE: Coordinates (17.5100, 78.8900) are provisional reference coordinates.
-- Demonstration buildings/paths are tagged 'demonstration_only' and verified = FALSE.
-- ============================================================================

INSERT INTO campuses (id, code, name, city, district, state, country, pin_code, center_lat, center_lng, boundary_verified, reg_number_pattern, timezone)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  'AURORA_BHONGIR',
  'Aurora Deemed University, Bhuvanagiri (Bhongir Campus)',
  'Bhongir',
  'Yadadri Bhuvanagiri',
  'Telangana',
  'India',
  '508116',
  17.5390768,
  78.9169954,
  TRUE,
  '^\d{2,3}U\d[A-Z]\d{4}$',
  'Asia/Kolkata'
)
ON CONFLICT (code) DO NOTHING;
