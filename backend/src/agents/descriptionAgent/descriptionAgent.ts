import { GoogleGenAI } from "@google/genai";
import { env } from "../../config/env.js";
import type { DescriptionIntelligence } from "../../types/domain.js";
import { logAgentActivity } from "../../services/auditService.js";

const SYNONYM_GROUPS: string[][] = [
  ["headphones", "headset", "earphones", "earbuds", "airpods", "pods"],
  ["wallet", "purse", "billfold", "cardholder"],
  ["black", "dark", "charcoal", "ebony", "obsidian"],
  ["silver", "metallic", "grey", "gray", "chrome", "steel", "aluminium", "aluminum"],
  ["laptop", "notebook", "macbook", "ultrabook", "computer"],
  ["phone", "smartphone", "mobile", "iphone", "android"],
  ["bag", "backpack", "rucksack", "satchel", "tote"],
  ["keys", "keychain", "keyring", "fob"],
  ["bottle", "flask", "thermos", "tumbler"],
  ["glasses", "spectacles", "sunglasses", "eyewear"],
  ["watch", "smartwatch", "timepiece"],
  ["leather", "faux", "hide"],
  ["wireless", "bluetooth", "cordless"],
  ["library", "reading", "study"],
  ["cafeteria", "canteen", "mess", "food"],
  ["bifold", "bi-fold", "foldable", "folding"],
];

const SYNONYM_CANONICAL = new Map<string, string>();
for (const group of SYNONYM_GROUPS) {
  const canonical = group[0];
  for (const word of group) {
    SYNONYM_CANONICAL.set(word, canonical);
  }
}

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "with", "near", "in", "on", "at", "of", "to",
  "for", "was", "is", "it", "my", "this", "that", "found", "lost", "around", "some",
]);

function tokenizeSemantic(text: string): string[] {
  const rawTokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));

  return rawTokens.map((t) => SYNONYM_CANONICAL.get(t) ?? t);
}

/**
 * Deterministic hashed semantic bag-of-concepts vector (128-dim) for local fallback
 */
function buildLocalSemanticVector(tokens: string[]): number[] {
  const dims = 128;
  const vec = new Array<number>(dims).fill(0);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    let hash = 2166136261;
    for (let c = 0; c < tok.length; c++) {
      hash ^= tok.charCodeAt(c);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % dims;
    vec[idx] += 1;
    if (i + 1 < tokens.length) {
      const bigram = `${tok}_${tokens[i + 1]}`;
      let bHash = 2166136261;
      for (let c = 0; c < bigram.length; c++) {
        bHash ^= bigram.charCodeAt(c);
        bHash = Math.imul(bHash, 16777619);
      }
      vec[Math.abs(bHash) % dims] += 0.7;
    }
  }
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  return norm > 0 ? vec.map((v) => v / norm) : vec;
}

export async function runDescriptionAgent(params: {
  reportId: string;
  title: string;
  category: string;
  description: string;
  brand?: string | null;
  primaryColour: string;
  secondaryColour?: string | null;
  distinctiveMarks?: string | null;
}): Promise<{
  intelligence: DescriptionIntelligence;
  embedding: number[];
}> {
  const started = Date.now();
  logAgentActivity({
    reportId: params.reportId,
    agentName: "DESCRIPTION_AGENT",
    action: "EXTRACT_SEMANTICS",
    executionStatus: "STARTED",
  });

  const combinedText = [
    params.title,
    params.category,
    params.description,
    params.brand ?? "",
    params.primaryColour,
    params.secondaryColour ?? "",
    params.distinctiveMarks ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const canonicalTokens = tokenizeSemantic(combinedText);
  const uniqueTokens = Array.from(new Set(canonicalTokens));

  let embedding: number[] | null = null;
  let embeddingSource: DescriptionIntelligence["embedding_source"] = "local_lexical_semantic_fallback";

  if (env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0) {
    try {
      const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
      const res = await ai.models.embedContent({
        model: env.GEMINI_EMBEDDING_MODEL,
        contents: combinedText,
      });
      if (res.embeddings?.[0]?.values) {
        embedding = res.embeddings[0].values;
        embeddingSource = "gemini_embedding";
      }
    } catch {
      // Fallback to local semantic vector if embedding call fails
    }
  }

  if (!embedding) {
    embedding = buildLocalSemanticVector(canonicalTokens);
  }

  const intelligence: DescriptionIntelligence = {
    normalized_summary: uniqueTokens.join(" "),
    key_entities: uniqueTokens.slice(0, 15),
    attributes: {
      object_terms: uniqueTokens.filter((t) =>
        ["headphones", "wallet", "laptop", "phone", "bag", "keys", "bottle", "glasses", "watch"].includes(t)
      ),
      colours: uniqueTokens.filter((t) =>
        ["black", "silver", "blue", "red", "green", "brown", "white", "orange", "purple", "yellow"].includes(t)
      ),
      materials: uniqueTokens.filter((t) => ["leather", "metal", "plastic", "fabric", "glass", "silver"].includes(t)),
      brands: params.brand ? [params.brand.trim().toLowerCase()] : [],
      distinctive_clues: params.distinctiveMarks
        ? params.distinctiveMarks.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
        : [],
    },
    embedding_source: embeddingSource,
    embedding_dimensions: embedding.length,
  };

  logAgentActivity({
    reportId: params.reportId,
    agentName: "DESCRIPTION_AGENT",
    action: "EXTRACT_SEMANTICS",
    executionStatus: embeddingSource === "gemini_embedding" ? "SUCCEEDED" : "FALLBACK",
    result: {
      embedding_source: embeddingSource,
      dimensions: embedding.length,
      entities: intelligence.key_entities.slice(0, 8),
    },
    durationMs: Date.now() - started,
  });

  return { intelligence, embedding };
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}

export function compareDescriptions(params: {
  lostIntel: DescriptionIntelligence | null;
  foundIntel: DescriptionIntelligence | null;
  lostEmbedding: number[] | null;
  foundEmbedding: number[] | null;
  lostRawText: string;
  foundRawText: string;
}): {
  available: boolean;
  score: number;
  positives: string[];
  conflicts: string[];
  details: string;
} {
  const positives: string[] = [];
  const conflicts: string[] = [];

  const lostTokens = new Set(tokenizeSemantic(params.lostRawText));
  const foundTokens = new Set(tokenizeSemantic(params.foundRawText));

  const shared = Array.from(lostTokens).filter((t) => foundTokens.has(t));
  const unionSize = new Set([...lostTokens, ...foundTokens]).size || 1;
  const jaccard = shared.length / unionSize;

  let vectorScore = 0;
  if (
    params.lostEmbedding &&
    params.foundEmbedding &&
    params.lostEmbedding.length === params.foundEmbedding.length
  ) {
    vectorScore = cosineSimilarity(params.lostEmbedding, params.foundEmbedding);
  } else {
    vectorScore = cosineSimilarity(
      buildLocalSemanticVector(Array.from(lostTokens)),
      buildLocalSemanticVector(Array.from(foundTokens))
    );
  }

  // Blend semantic vector similarity (70%) + canonical concept overlap (30%)
  let rawScore = Math.round((vectorScore * 0.7 + Math.min(1, jaccard * 2.2) * 0.3) * 100);

  if (shared.length > 0) {
    positives.push(`Shared semantic concepts: ${shared.slice(0, 6).join(", ")}`);
  }

  // Contradiction detection: wired vs wireless, or incompatible object concepts
  const lostObj = params.lostIntel?.attributes.object_terms ?? [];
  const foundObj = params.foundIntel?.attributes.object_terms ?? [];
  if (lostObj.length > 0 && foundObj.length > 0) {
    const objIntersection = lostObj.filter((o) => foundObj.includes(o));
    if (objIntersection.length === 0) {
      conflicts.push(`Object description mismatch (${lostObj.join("/")} vs ${foundObj.join("/")})`);
      rawScore = Math.max(0, rawScore - 35);
    } else {
      positives.push(`Object concept alignment: ${objIntersection.join(", ")}`);
    }
  }

  const lostWired = params.lostRawText.toLowerCase().includes("wired") && !params.lostRawText.toLowerCase().includes("wireless");
  const foundWireless = params.foundRawText.toLowerCase().includes("wireless") || params.foundRawText.toLowerCase().includes("bluetooth");
  if (lostWired && foundWireless) {
    conflicts.push("Connectivity contradiction: wired vs wireless");
    rawScore = Math.max(0, rawScore - 25);
  }

  return {
    available: true,
    score: Math.max(0, Math.min(100, rawScore)),
    positives,
    conflicts,
    details: `Semantic vector similarity ${Math.round(vectorScore * 100)}% with ${shared.length} shared concepts.`,
  };
}
