export type AccountStatus =
  | "PENDING_VERIFICATION"
  | "ACTIVE"
  | "SUSPENDED"
  | "INACTIVE"
  | "REVOKED";

export type UserRole = "STUDENT" | "ADMIN";

export type UserCategory = "STUDENT" | "STAFF" | "FACULTY" | "VISITOR" | "SECURITY" | "VENDOR" | "OTHER";

export interface UserProfile {
  id: string;
  campusId: string;
  role: UserRole;
  userCategory?: UserCategory;
  accessCode?: string | null;
  fullName: string;
  institutionalEmail: string | null;
  accountStatus: AccountStatus;
  auroraVerified: boolean;
  department?: string | null;
  batchYear?: number | null;
  eligibilityStatus?: string | null;
  createdAt?: string | null;
}

export interface StructuredVisionAnalysis {
  category: string;
  object_type: string;
  primary_colour: string;
  secondary_colour: string;
  brand: string;
  material: string;
  shape: string;
  distinctive_features: string[];
  visible_identifying_marks: string[];
  confidence_notes: string[];
  analysis_source: "gemini_vision" | "local_pixel_fallback" | "user_edited";
  model_used?: string;
  analyzed_at: string;
}

export interface ItemReport {
  id: string;
  userId: string;
  reportType: "LOST" | "FOUND";
  title: string;
  category: string;
  description: string;
  brand: string | null;
  primaryColour: string;
  secondaryColour: string | null;
  distinctiveMarks: string | null;
  additionalDetails: string | null;
  imagePath: string | null;
  aiAnalysis: StructuredVisionAnalysis | null;
  aiStatus: "PENDING" | "PROCESSING" | "COMPLETED" | "FALLBACK" | "FAILED";
  aiError: string | null;
  campusPlaceId: string | null;
  areaLabel: string | null;
  latitude: number;
  longitude: number;
  eventTimestamp: string;
  itemAvailable: boolean;
  isDemo: boolean;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface MatchEvidenceExplanation {
  summary: string;
  positive_evidence: string[];
  conflicting_evidence: string[];
  signals_used: {
    visual: { available: boolean; raw_score: number | null; effective_weight: number; details: string };
    description: { available: boolean; raw_score: number | null; effective_weight: number; details: string };
    location: { available: boolean; raw_score: number | null; effective_weight: number; distance_meters: number | null; details: string };
    time: { available: boolean; raw_score: number | null; effective_weight: number; delta_minutes: number | null; details: string };
  };
  disclaimer: string;
}

export interface MatchRecord {
  id: string;
  lostReportId: string;
  foundReportId: string;
  visualScore: number;
  descriptionScore: number;
  locationScore: number;
  timeScore: number;
  overallScore: number;
  confidenceTier: "HIGH" | "MEDIUM" | "LOW";
  evidenceExplanation: MatchEvidenceExplanation;
  matchStatus: string;
  isDemo: boolean;
  viewerRoleInMatch: "OWNER" | "FINDER" | "ADMIN" | "VIEWER";
  createdAt: string;
  lostItem: Partial<ItemReport> & { id: string; title: string };
  foundItem: Partial<ItemReport> & { id: string; title: string };
}

export interface CampusBuilding {
  id: string;
  name: string;
  code: string | null;
  category: string;
  description: string | null;
  center_lat: number;
  center_lng: number;
  data_source: string;
  verification_status: "verified" | "pending" | "demonstration_only";
  verified: number;
}

export interface CampusPlace {
  id: string;
  building_id: string | null;
  name: string;
  category: string;
  description: string | null;
  latitude: number;
  longitude: number;
  verification_status: "verified" | "pending" | "demonstration_only";
  verified: number;
}

export interface CampusNode {
  id: string;
  label: string | null;
  latitude: number;
  longitude: number;
  node_type: string;
  building_id: string | null;
  accessible: number;
  verification_status: "verified" | "pending" | "demonstration_only";
  verified: number;
}

export interface CampusEdge {
  id: string;
  source_node_id: string;
  target_node_id: string;
  distance_meters: number;
  path_type: string;
  accessible: number;
  restricted: number;
  temporarily_closed: number;
  verification_status: "verified" | "pending" | "demonstration_only";
  verified: number;
}

export interface ComputedRoute {
  routeType: "SHORTEST" | "ACCESSIBLE" | "ALTERNATIVE";
  dataMode: "verified_campus" | "demonstration_only";
  totalDistanceMeters: number;
  estimatedWalkingSeconds: number;
  nodeIds: string[];
  coordinates: [number, number][];
  steps: Array<{
    instruction: string;
    fromLabel: string;
    toLabel: string;
    distanceMeters: number;
    pathType: string;
    accessible: boolean;
    bearingDegrees: number;
  }>;
}
