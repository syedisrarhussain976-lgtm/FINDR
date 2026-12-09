import { GoogleGenAI } from "@google/genai";
import sharp from "sharp";
import { env } from "../../config/env.js";
import type { StructuredVisionAnalysis } from "../../types/domain.js";
import { logAgentActivity } from "../../services/auditService.js";

const VISION_JSON_SCHEMA = {
  type: "object",
  properties: {
    category: { type: "string" },
    object_type: { type: "string" },
    primary_colour: { type: "string" },
    secondary_colour: { type: "string" },
    brand: { type: "string" },
    material: { type: "string" },
    shape: { type: "string" },
    distinctive_features: { type: "array", items: { type: "string" } },
    visible_identifying_marks: { type: "array", items: { type: "string" } },
    confidence_notes: { type: "array", items: { type: "string" } },
  },
  required: [
    "category",
    "object_type",
    "primary_colour",
    "secondary_colour",
    "brand",
    "material",
    "shape",
    "distinctive_features",
    "visible_identifying_marks",
    "confidence_notes",
  ],
};

function rgbToColorName(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;

  if (delta < 22) {
    if (lightness < 55) return "Black";
    if (lightness < 115) return "Dark Grey";
    if (lightness < 185) return "Silver";
    return "White";
  }

  if (r > g + 35 && r > b + 35) {
    if (g > 110) return "Orange";
    if (lightness < 95) return "Maroon";
    return "Red";
  }
  if (g > r + 25 && g > b + 25) return "Green";
  if (b > r + 25 && b > g + 25) {
    if (lightness < 90) return "Navy Blue";
    return "Blue";
  }
  if (r > 150 && g > 130 && b < 95) return "Yellow";
  if (r > 95 && g > 55 && b < 60) return "Brown";
  if (r > 110 && b > 110 && g < 90) return "Purple";
  return "Multicolour";
}

export async function runVisionAgent(params: {
  reportId: string;
  imageBuffer: Buffer | null;
  mimeType?: string | null;
  userHints: {
    title: string;
    category: string;
    primaryColour: string;
    secondaryColour?: string | null;
    brand?: string | null;
    distinctiveMarks?: string | null;
  };
}): Promise<{
  analysis: StructuredVisionAnalysis | null;
  imageEmbedding: number[] | null;
  status: "COMPLETED" | "FALLBACK" | "FAILED" | "SKIPPED";
  error?: string;
}> {
  const started = Date.now();
  logAgentActivity({
    reportId: params.reportId,
    agentName: "VISION_AGENT",
    action: "ANALYZE_IMAGE",
    executionStatus: "STARTED",
  });

  if (!params.imageBuffer) {
    logAgentActivity({
      reportId: params.reportId,
      agentName: "VISION_AGENT",
      action: "ANALYZE_IMAGE",
      executionStatus: "SKIPPED",
      result: { reason: "No image uploaded on report" },
      durationMs: Date.now() - started,
    });
    return { analysis: null, imageEmbedding: null, status: "SKIPPED" };
  }

  // Attempt real Google Gemini multimodal vision analysis when GEMINI_API_KEY is configured
  if (env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0) {
    try {
      const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
      const base64Data = params.imageBuffer.toString("base64");
      const mimeType = params.mimeType || "image/jpeg";

      const prompt = [
        "You are FINDR Vision Agent for a university Lost & Found system.",
        "Analyze the uploaded item photograph carefully and extract ONLY visually verifiable attributes.",
        "Do NOT invent brands, serial numbers, or marks that are not clearly visible.",
        "If an attribute cannot be determined from the image, return 'Unknown'.",
        "Avoid extracting or repeating sensitive personal data (ID numbers, phone numbers, card numbers).",
        `Context hint from reporter: title='${params.userHints.title}', category='${params.userHints.category}'.`,
      ].join(" ");

      const interaction = await ai.interactions.create({
        model: env.GEMINI_VISION_MODEL,
        input: [
          { type: "text", text: prompt },
          { type: "image", data: base64Data, mime_type: mimeType },
        ],
        response_format: VISION_JSON_SCHEMA,
      });

      const rawText = interaction.output_text ?? "";
      const parsed = JSON.parse(rawText) as Omit<
        StructuredVisionAnalysis,
        "analysis_source" | "model_used" | "analyzed_at"
      >;

      let imageEmbedding: number[] | null = null;
      try {
        const embedRes = await ai.models.embedContent({
          model: env.GEMINI_MULTIMODAL_EMBEDDING_MODEL,
          contents: [
            {
              inlineData: { data: base64Data, mimeType },
            },
            {
              text: `${parsed.category} ${parsed.object_type} ${parsed.primary_colour} ${parsed.brand} ${parsed.distinctive_features.join(" ")}`,
            },
          ],
        });
        if (embedRes.embeddings?.[0]?.values) {
          imageEmbedding = embedRes.embeddings[0].values;
        }
      } catch {
        // Multimodal embedding optional if model quota or endpoint unavailable
      }

      const analysis: StructuredVisionAnalysis = {
        ...parsed,
        analysis_source: "gemini_vision",
        model_used: env.GEMINI_VISION_MODEL,
        analyzed_at: new Date().toISOString(),
      };

      logAgentActivity({
        reportId: params.reportId,
        agentName: "VISION_AGENT",
        action: "ANALYZE_IMAGE",
        executionStatus: "SUCCEEDED",
        result: {
          model: env.GEMINI_VISION_MODEL,
          object_type: analysis.object_type,
          has_image_embedding: Boolean(imageEmbedding),
        },
        durationMs: Date.now() - started,
      });

      return { analysis, imageEmbedding, status: "COMPLETED" };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Gemini vision request failed";
      // Fall through to honest fallback while recording the provider error
      const fallback = await buildLocalPixelFallback(params.imageBuffer, params.userHints, errorMsg);
      logAgentActivity({
        reportId: params.reportId,
        reportId_note: undefined,
        agentName: "VISION_AGENT",
        action: "ANALYZE_IMAGE",
        executionStatus: "FAILED",
        result: { error: errorMsg, fallback_applied: true },
        durationMs: Date.now() - started,
      } as never);
      return {
        analysis: fallback,
        imageEmbedding: null,
        status: "FAILED",
        error: errorMsg,
      };
    }
  }

  // GEMINI_API_KEY not configured: run honest local pixel + metadata fallback
  const fallback = await buildLocalPixelFallback(
    params.imageBuffer,
    params.userHints,
    "GEMINI_API_KEY is not configured; extracted pixel colour statistics and reporter metadata."
  );

  logAgentActivity({
    reportId: params.reportId,
    agentName: "VISION_AGENT",
    action: "ANALYZE_IMAGE",
    executionStatus: "FALLBACK",
    result: { reason: "GEMINI_API_KEY unconfigured", primary_colour: fallback.primary_colour },
    durationMs: Date.now() - started,
  });

  return {
    analysis: fallback,
    imageEmbedding: null,
    status: "FALLBACK",
    error: "GEMINI_API_KEY not configured — using local pixel metadata fallback.",
  };
}

async function buildLocalPixelFallback(
  imageBuffer: Buffer,
  hints: {
    title: string;
    category: string;
    primaryColour: string;
    secondaryColour?: string | null;
    brand?: string | null;
    distinctiveMarks?: string | null;
  },
  note: string
): Promise<StructuredVisionAnalysis> {
  let detectedColour = hints.primaryColour || "Unknown";
  let aspectNote = "Dimensions unavailable";

  try {
    const img = sharp(imageBuffer);
    const meta = await img.metadata();
    const stats = await img.stats();
    if (stats.dominant) {
      detectedColour = rgbToColorName(stats.dominant.r, stats.dominant.g, stats.dominant.b);
    }
    if (meta.width && meta.height) {
      aspectNote = `Image ${meta.width}x${meta.height}px`;
    }
  } catch {
    // Keep reporter hint colour
  }

  return {
    category: hints.category || "Other",
    object_type: hints.title || "Unspecified Item",
    primary_colour: detectedColour,
    secondary_colour: hints.secondaryColour || "Unknown",
    brand: hints.brand || "Unknown",
    material: "Unknown",
    shape: "Unknown",
    distinctive_features: hints.distinctiveMarks
      ? hints.distinctiveMarks.split(",").map((s) => s.trim()).filter(Boolean)
      : [],
    visible_identifying_marks: [],
    confidence_notes: [note, aspectNote],
    analysis_source: "local_pixel_fallback",
    analyzed_at: new Date().toISOString(),
  };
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

function normalizeToken(v?: string | null): string {
  return (v ?? "").trim().toLowerCase();
}

export function computeVisualSimilarity(params: {
  lostAnalysis: StructuredVisionAnalysis | null;
  foundAnalysis: StructuredVisionAnalysis | null;
  lostEmbedding: number[] | null;
  foundEmbedding: number[] | null;
  lostMeta: { category: string; primaryColour: string; secondaryColour?: string | null; brand?: string | null };
  foundMeta: { category: string; primaryColour: string; secondaryColour?: string | null; brand?: string | null };
}): {
  available: boolean;
  score: number | null;
  positives: string[];
  conflicts: string[];
  details: string;
} {
  const positives: string[] = [];
  const conflicts: string[] = [];

  const la = params.lostAnalysis;
  const fa = params.foundAnalysis;

  if (!la && !fa && !params.lostEmbedding && !params.foundEmbedding) {
    return {
      available: false,
      score: null,
      positives,
      conflicts,
      details: "Neither report includes an analysed image; visual signal excluded and weights renormalized.",
    };
  }

  let attributeScore = 50;
  let checks = 0;
  let earned = 0;

  const lostCat = normalizeToken(la?.category || params.lostMeta.category);
  const foundCat = normalizeToken(fa?.category || params.foundMeta.category);
  if (lostCat && foundCat && lostCat !== "unknown" && foundCat !== "unknown") {
    checks += 30;
    if (lostCat === foundCat) {
      earned += 30;
      positives.push(`Visual category matches (${lostCat})`);
    } else {
      conflicts.push(`Category mismatch: lost '${lostCat}' vs found '${foundCat}'`);
    }
  }

  const lostColour = normalizeToken(la?.primary_colour || params.lostMeta.primaryColour);
  const foundColour = normalizeToken(fa?.primary_colour || params.foundMeta.primaryColour);
  if (lostColour && foundColour && lostColour !== "unknown" && foundColour !== "unknown") {
    checks += 25;
    if (
      lostColour === foundColour ||
      lostColour.includes(foundColour) ||
      foundColour.includes(lostColour) ||
      (["black", "dark grey", "charcoal", "navy blue"].includes(lostColour) &&
        ["black", "dark grey", "charcoal", "navy blue"].includes(foundColour))
    ) {
      earned += lostColour === foundColour ? 25 : 18;
      positives.push(`Primary colour compatible (${lostColour} / ${foundColour})`);
    } else {
      conflicts.push(`Primary colour differs (${lostColour} vs ${foundColour})`);
    }
  }

  const lostObj = normalizeToken(la?.object_type);
  const foundObj = normalizeToken(fa?.object_type);
  if (lostObj && foundObj && lostObj !== "unknown" && foundObj !== "unknown") {
    checks += 25;
    const lostWords = new Set(lostObj.split(/\s+/));
    const overlap = foundObj.split(/\s+/).filter((w) => lostWords.has(w));
    if (overlap.length > 0) {
      earned += 25;
      positives.push(`Object type aligns (${overlap.join(", ")})`);
    } else {
      earned += 5;
    }
  }

  const lostBrand = normalizeToken(la?.brand || params.lostMeta.brand);
  const foundBrand = normalizeToken(fa?.brand || params.foundMeta.brand);
  if (lostBrand && foundBrand && lostBrand !== "unknown" && foundBrand !== "unknown") {
    checks += 20;
    if (lostBrand === foundBrand) {
      earned += 20;
      positives.push(`Brand matches (${lostBrand})`);
    } else {
      conflicts.push(`Brand mismatch (${lostBrand} vs ${foundBrand})`);
    }
  }

  if (checks > 0) {
    attributeScore = Math.round((earned / checks) * 100);
  }

  if (params.lostEmbedding && params.foundEmbedding) {
    const embSim = Math.round(cosineSimilarity(params.lostEmbedding, params.foundEmbedding) * 100);
    const blended = Math.round(embSim * 0.6 + attributeScore * 0.4);
    positives.push(`Multimodal image embedding similarity: ${embSim}%`);
    return {
      available: true,
      score: Math.max(0, Math.min(100, blended)),
      positives,
      conflicts,
      details: `Blended multimodal embedding (${embSim}/100) and structured visual attributes (${attributeScore}/100).`,
    };
  }

  return {
    available: true,
    score: Math.max(0, Math.min(100, attributeScore)),
    positives,
    conflicts,
    details: `Structured visual attribute comparison score: ${attributeScore}/100.`,
  };
}
