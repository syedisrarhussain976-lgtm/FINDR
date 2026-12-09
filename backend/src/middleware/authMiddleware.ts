import type { NextFunction, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { getDb } from "../db/database.js";
import type { AccountStatus, AuthenticatedUser, UserCategory, UserRole } from "../types/domain.js";
import { verifySessionToken } from "../utils/crypto.js";

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication requests. Please wait before trying again." },
});

export const verificationRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many verification attempts. Please wait before trying again." },
});

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;

  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: "Invalid or expired session token." });
    return;
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, campus_id, role, user_category, access_code, account_status, full_name, institutional_email, aurora_verified
       FROM profiles WHERE id = ?`
    )
    .get(payload.sub) as
    | {
        id: string;
        campus_id: string;
        role: UserRole;
        user_category: UserCategory;
        access_code: string | null;
        account_status: AccountStatus;
        full_name: string;
        institutional_email: string | null;
        aurora_verified: number;
      }
    | undefined;

  if (!row) {
    res.status(401).json({ error: "Session account no longer exists." });
    return;
  }

  if (row.account_status !== "ACTIVE") {
    res.status(403).json({
      error: `Account is currently ${row.account_status}. Active university status is required.`,
      accountStatus: row.account_status,
    });
    return;
  }

  req.user = {
    id: row.id,
    campusId: row.campus_id,
    role: row.role,
    userCategory: row.user_category || "STUDENT",
    accessCode: row.access_code ?? null,
    accountStatus: row.account_status,
    fullName: row.full_name,
    institutionalEmail: row.institutional_email,
    auroraVerified: Boolean(row.aurora_verified),
  };

  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (req.user.role !== "ADMIN") {
    res.status(403).json({ error: "Administrator authorisation required." });
    return;
  }
  next();
}
