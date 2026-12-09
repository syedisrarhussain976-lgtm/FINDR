import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export function normalizeRegNumber(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

export function hmacDigest(value: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

export function hashRegNumber(raw: string): string {
  return hmacDigest(normalizeRegNumber(raw), env.REG_NUMBER_HMAC_SECRET);
}

export function maskRegNumber(raw: string): string {
  const norm = normalizeRegNumber(raw);
  if (norm.length <= 4) return "****";
  return `${norm.slice(0, 3)}${"*".repeat(Math.max(2, norm.length - 6))}${norm.slice(-3)}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

/**
 * Normalizes private verification answers for fair comparison
 * (case-insensitive, trims, collapses whitespace, strips minor punctuation)
 * without ever storing plaintext or sending it to an LLM.
 */
export function normalizeVerificationAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function hashPrivateAnswer(rawAnswer: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  const normalized = normalizeVerificationAnswer(rawAnswer);
  const derived = crypto
    .scryptSync(`${normalized}:${env.PRIVATE_ANSWER_PEPPER}`, salt, 64)
    .toString("hex");
  return { hash: derived, salt };
}

export function verifyPrivateAnswer(
  submittedAnswer: string,
  storedHash: string,
  salt: string
): boolean {
  const normalized = normalizeVerificationAnswer(submittedAnswer);
  if (!normalized) return false;
  const derived = crypto.scryptSync(`${normalized}:${env.PRIVATE_ANSWER_PEPPER}`, salt, 64);
  const storedBuf = Buffer.from(storedHash, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashOtp(otp: string): string {
  return hmacDigest(otp.trim(), env.JWT_SECRET);
}

export function generateNumericOtp(length = 6): string {
  const max = 10 ** length;
  const min = 10 ** (length - 1);
  return String(crypto.randomInt(min, max));
}

export function hashQrToken(rawToken: string): string {
  return hmacDigest(rawToken.trim(), env.QR_TOKEN_HMAC_SECRET);
}

export interface SessionJwtPayload {
  sub: string;
  role: "STUDENT" | "ADMIN";
  campusId: string;
  accountStatus: string;
}

export function signSessionToken(payload: SessionJwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: "12h" });
}

export function verifySessionToken(token: string): SessionJwtPayload | null {
  try {
    return jwt.verify(token, env.JWT_SECRET) as SessionJwtPayload;
  } catch {
    return null;
  }
}

export function generateUuid(): string {
  return crypto.randomUUID();
}
