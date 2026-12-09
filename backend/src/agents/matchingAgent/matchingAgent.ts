import { env } from "../../config/env.js";
import type {
  DescriptionIntelligence,
  MatchEvidenceExplanation,
  StructuredVisionAnalysis,
} from "../../types/domain.js";
import { compareDescriptions } from "../descriptionAgent/descriptionAgent.js";
import { runContextAgent } from "../contextAgent/contextAgent.js";
import { computeVisualSimilarity } from "../visionAgent/visionAgent.js";

export interface ReportForMatching {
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
  aiAnalysis: StructuredVisionAnalysis | null;
  descriptionIntelligence: DescriptionIntelligence | null;
  descriptionEmbedding: number[] | null;
  imageEmbedding: number[] | null;
  campusPlaceId: string | null;
  areaLabel: string | null;
  latitude: number;
  longitude: number;
  eventTimestamp: string;
}

export interface ComputedMatchResult {
  visualScore: number;
  descriptionScore: number;
  locationScore: number;
  timeScore: number;
  overallScore: number;
  confidenceTier: "HIGH" | "MEDIUM" | "LOW";
  explanation: MatchEvidenceExplanation;
  passesLowThreshold: boolean;
}

export function evaluateMatchCandidate(
  lost: ReportForMatching,
  found: ReportForMatching
): ComputedMatchResult {
  if (lost.reportType !== "LOST" || found.reportType !== "FOUND") {
    throw new Error("Matching Engine only compares LOST reports against FOUND reports.");
  }

  const visual = computeVisualSimilarity({
    lostAnalysis: lost.aiAnalysis,
    foundAnalysis: found.aiAnalysis,
    lostEmbedding: lost.imageEmbedding,
    foundEmbedding: found.imageEmbedding,
    lostMeta: {
      category: lost.category,
      primaryColour: lost.primaryColour,
      secondaryColour: lost.secondaryColour,
      brand: lost.brand,
    },
    foundMeta: {
      category: found.category,
      primaryColour: found.primaryColour,
      secondaryColour: found.secondaryColour,
      brand: found.brand,
    },
  });

  const lostRawText = `${lost.title} ${lost.category} ${lost.description} ${lost.brand ?? ""} ${lost.primaryColour} ${lost.secondaryColour ?? ""} ${lost.distinctiveMarks ?? ""}`;
  const foundRawText = `${found.title} ${found.category} ${found.description} ${found.brand ?? ""} ${found.primaryColour} ${found.secondaryColour ?? ""} ${found.distinctiveMarks ?? ""}`;

  const desc = compareDescriptions({
    lostIntel: lost.descriptionIntelligence,
    foundIntel: found.descriptionIntelligence,
    lostEmbedding: lost.descriptionEmbedding,
    foundEmbedding: found.descriptionEmbedding,
    lostRawText,
    foundRawText,
  });

  const ctx = runContextAgent({
    lostLat: lost.latitude,
    lostLng: lost.longitude,
    lostAreaLabel: lost.areaLabel,
    lostPlaceId: lost.campusPlaceId,
    lostTimestamp: lost.eventTimestamp,
    foundLat: found.latitude,
    foundLng: found.longitude,
    foundAreaLabel: found.areaLabel,
    foundPlaceId: found.campusPlaceId,
    foundTimestamp: found.eventTimestamp,
  });

  // Dynamic weight renormalization when signals are unavailable
  const baseWeights = {
    visual: visual.available ? env.MATCH_WEIGHT_VISUAL : 0,
    description: desc.available ? env.MATCH_WEIGHT_DESCRIPTION : 0,
    location: ctx.location.available ? env.MATCH_WEIGHT_LOCATION : 0,
    time: ctx.time.available ? env.MATCH_WEIGHT_TIME : 0,
  };

  const weightSum =
    baseWeights.visual +
    baseWeights.description +
    baseWeights.location +
    baseWeights.time || 1;

  const effVisual = baseWeights.visual / weightSum;
  const effDesc = baseWeights.description / weightSum;
  const effLoc = baseWeights.location / weightSum;
  const effTime = baseWeights.time / weightSum;

  let weightedScore =
    (visual.score ?? 0) * effVisual +
    desc.score * effDesc +
    ctx.location.score * effLoc +
    ctx.time.score * effTime;

  const positives = [
    ...visual.positives,
    ...desc.positives,
    ...ctx.location.positives,
    ...ctx.time.positives,
  ];

  const conflicts = [
    ...visual.conflicts,
    ...desc.conflicts,
    ...ctx.location.conflicts,
    ...ctx.time.conflicts,
  ];

  // Explicit contradiction penalty: never blindly inflate score when major contradictions exist
  if (conflicts.length >= 2) {
    weightedScore = Math.max(0, weightedScore - conflicts.length * 8);
  } else if (conflicts.some((c) => c.toLowerCase().includes("category mismatch"))) {
    weightedScore = Math.max(0, weightedScore - 22);
  }

  const overallScore = Math.round(Math.max(0, Math.min(100, weightedScore)) * 10) / 10;

  let confidenceTier: "HIGH" | "MEDIUM" | "LOW" = "LOW";
  if (overallScore >= env.MATCH_THRESHOLD_HIGH) confidenceTier = "HIGH";
  else if (overallScore >= env.MATCH_THRESHOLD_MEDIUM) confidenceTier = "MEDIUM";

  const summary =
    conflicts.length > 0
      ? `Candidate score ${overallScore}/100 (${confidenceTier}). ${positives.length} supporting signal(s) found, with ${conflicts.length} contradiction(s) noted for review.`
      : `Candidate score ${overallScore}/100 (${confidenceTier}) backed by ${positives.length} aligned visual, semantic, spatial, and temporal signal(s).`;

  const explanation: MatchEvidenceExplanation = {
    summary,
    positive_evidence: positives,
    conflicting_evidence: conflicts,
    signals_used: {
      visual: {
        available: visual.available,
        raw_score: visual.score,
        effective_weight: Math.round(effVisual * 1000) / 1000,
        details: visual.details,
      },
      description: {
        available: desc.available,
        raw_score: desc.score,
        effective_weight: Math.round(effDesc * 1000) / 1000,
        details: desc.details,
      },
      location: {
        available: ctx.location.available,
        raw_score: ctx.location.score,
        effective_weight: Math.round(effLoc * 1000) / 1000,
        distance_meters: ctx.location.distanceMeters,
        details: ctx.location.details,
      },
      time: {
        available: ctx.time.available,
        raw_score: ctx.time.score,
        effective_weight: Math.round(effTime * 1000) / 1000,
        delta_minutes: ctx.time.deltaMinutes,
        details: ctx.time.details,
      },
    },
    disclaimer:
      "This match score is a candidate-ranking signal, not proof of ownership. Complete private ownership verification before handover.",
  };

  return {
    visualScore: visual.score ?? 0,
    descriptionScore: desc.score,
    locationScore: ctx.location.score,
    timeScore: ctx.time.score,
    overallScore,
    confidenceTier,
    explanation,
    passesLowThreshold: overallScore >= env.MATCH_THRESHOLD_LOW,
  };
}
