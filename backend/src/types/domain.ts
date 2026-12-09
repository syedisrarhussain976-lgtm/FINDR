export type AccountStatus =
  | "PENDING_VERIFICATION"
  | "ACTIVE"
  | "SUSPENDED"
  | "INACTIVE"
  | "REVOKED";

export type UserRole = "STUDENT" | "ADMIN";

export type UserCategory = "STUDENT" | "STAFF" | "FACULTY" | "VISITOR" | "SECURITY" | "VENDOR" | "OTHER";

export type ReportType = "LOST" | "FOUND";

export type ReportStatus =
  | "OPEN"
  | "PROCESSING"
  | "POTENTIAL_MATCH"
  | "VERIFICATION_PENDING"
  | "VERIFIED"
  | "HANDOVER_PENDING"
  | "RECOVERED"
  | "CLOSED";

export type AiStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FALLBACK" | "FAILED";

export type MapVerificationStatus = "verified" | "pending" | "demonstration_only";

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

export interface DescriptionIntelligence {
  normalized_summary: string;
  key_entities: string[];
  attributes: {
    object_terms: string[];
    colours: string[];
    materials: string[];
    brands: string[];
    distinctive_clues: string[];
  };
  embedding_source: "gemini_embedding" | "local_lexical_semantic_fallback";
  embedding_dimensions: number;
  vector?: number[];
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

export interface AuthenticatedUser {
  id: string;
  campusId: string;
  role: UserRole;
  userCategory: UserCategory;
  accessCode: string | null;
  accountStatus: AccountStatus;
  fullName: string;
  institutionalEmail: string | null;
  auroraVerified: boolean;
}
