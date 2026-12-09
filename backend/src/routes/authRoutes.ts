import { Router } from "express";
import { z } from "zod";
import { authRateLimiter, requireAuth } from "../middleware/authMiddleware.js";
import {
  confirmPasswordReset,
  loginWithCredentials,
  registerStudent,
  requestPasswordReset,
  verifyRegistrationOtp,
} from "../services/authService.js";
import { logSecurityAudit } from "../services/auditService.js";
import { getDb } from "../db/database.js";

const router = Router();

const userCategoryEnum = z.enum(["STUDENT", "STAFF", "FACULTY", "VISITOR", "SECURITY", "VENDOR", "OTHER"]);

const registerSchema = z
  .object({
    userCategory: userCategoryEnum.default("STUDENT"),
    registrationNumber: z.string().max(32).optional(),
    fullName: z.string().min(2).max(120),
    email: z.string().email().optional().or(z.literal("")),
    password: z.string().min(8).max(128),
  })
  .refine(
    (d) => d.userCategory !== "STUDENT" || Boolean(d.registrationNumber && d.registrationNumber.trim().length >= 4),
    { message: "University registration number is required for student registration." }
  );

const verifySchema = z.object({
  registrationNumber: z.string().min(4).max(32),
  otp: z.string().regex(/^\d{6}$/),
});

const loginSchema = z
  .object({
    registrationNumber: z.string().max(32).optional(),
    fullName: z.string().max(120).optional(),
    userCategory: userCategoryEnum.optional(),
    password: z.string().min(1).max(128).optional(),
    otp: z.string().regex(/^\d{6}$/).optional(),
  })
  .refine((d) => Boolean(d.password || d.otp), {
    message: "Provide either a password or a 6-digit OTP.",
  })
  .refine((d) => Boolean(d.registrationNumber || (d.fullName && d.userCategory)), {
    message: "Provide your ID or your Full Name & Category.",
  });

const resetRequestSchema = z.object({
  action: z.enum(["request", "confirm"]).default("request"),
  registrationNumber: z.string().min(4).max(32),
  otp: z.string().regex(/^\d{6}$/).optional(),
  newPassword: z.string().min(8).max(128).optional(),
});

router.post("/register", authRateLimiter, async (req, res) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const result = await registerStudent({
      ...parsed,
      email: parsed.email || undefined,
      ipAddress: req.ip,
    });
    res.status(result.statusCode).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Invalid registration input." });
  }
});

router.post("/verify", authRateLimiter, (req, res) => {
  try {
    const parsed = verifySchema.parse(req.body);
    const result = verifyRegistrationOtp({ ...parsed, ipAddress: req.ip });
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.message });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Invalid verification input." });
  }
});

router.post("/login", authRateLimiter, (req, res) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const result = loginWithCredentials({ ...parsed, ipAddress: req.ip });
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.message, accountStatus: result.accountStatus });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Invalid login input." });
  }
});

router.post("/logout", requireAuth, (req, res) => {
  logSecurityAudit({
    actorUserId: req.user?.id,
    eventType: "LOGOUT",
    ipAddress: req.ip,
  });
  res.json({ ok: true, message: "Signed out successfully." });
});

router.post("/password-reset", authRateLimiter, async (req, res) => {
  try {
    const parsed = resetRequestSchema.parse(req.body);
    if (parsed.action === "confirm") {
      if (!parsed.otp || !parsed.newPassword) {
        res.status(400).json({ error: "OTP and newPassword are required to confirm password reset." });
        return;
      }
      const result = confirmPasswordReset({
        registrationNumber: parsed.registrationNumber,
        otp: parsed.otp,
        newPassword: parsed.newPassword,
        ipAddress: req.ip,
      });
      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.message });
        return;
      }
      res.json(result);
      return;
    }
    const result = await requestPasswordReset({
      registrationNumber: parsed.registrationNumber,
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Password reset request failed." });
  }
});

router.get("/me", requireAuth, (req, res) => {
  const db = getDb();
  const extra = db
    .prepare(
      `SELECT p.created_at, sr.department, sr.batch_year, sr.eligibility_status
       FROM profiles p
       LEFT JOIN student_registry sr ON sr.id = p.student_registry_id
       WHERE p.id = ?`
    )
    .get(req.user!.id) as
    | { created_at: string; department: string | null; batch_year: number | null; eligibility_status: string | null }
    | undefined;

  res.json({
    user: {
      ...req.user,
      department: extra?.department ?? null,
      batchYear: extra?.batch_year ?? null,
      eligibilityStatus: extra?.eligibility_status ?? null,
      createdAt: extra?.created_at ?? null,
    },
  });
});

export default router;
