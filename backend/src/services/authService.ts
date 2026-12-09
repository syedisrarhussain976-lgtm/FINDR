import crypto from "node:crypto";
import { env } from "../config/env.js";
import { getDb } from "../db/database.js";
import type { AccountStatus, UserCategory, UserRole } from "../types/domain.js";
import {
  generateNumericOtp,
  generateUuid,
  hashOtp,
  hashPassword,
  hashRegNumber,
  maskRegNumber,
  normalizeRegNumber,
  signSessionToken,
  verifyPassword,
} from "../utils/crypto.js";
import { logSecurityAudit } from "./auditService.js";
import { createNotification, sendOptionalEmail } from "./notificationService.js";

const GENERIC_REGISTER_REJECT =
  "Registration could not be completed with the provided university identifier. Please contact campus administration if you believe you are eligible.";

const CATEGORY_PREFIX: Record<Exclude<UserCategory, "STUDENT">, string> = {
  STAFF: "STF",
  FACULTY: "FAC",
  VISITOR: "VIS",
  SECURITY: "SEC",
  VENDOR: "VEN",
  OTHER: "OTH",
};

export function validateRegNumberSyntax(rawRegNumber: string, pattern?: string): string {
  const normalized = normalizeRegNumber(rawRegNumber);
  const regex = new RegExp(pattern || env.REG_NUMBER_PATTERN);
  if (!regex.test(normalized)) {
    throw new Error("University registration number format is invalid (e.g. 252U1R1235).");
  }
  return normalized;
}

function generateCampusAccessCode(category: Exclude<UserCategory, "STUDENT">): string {
  const prefix = CATEGORY_PREFIX[category] || "CAM";
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${suffix}`;
}

export async function registerStudent(params: {
  registrationNumber?: string;
  userCategory?: UserCategory;
  fullName: string;
  email?: string;
  password: string;
  ipAddress?: string;
}) {
  const db = getDb();
  const category: UserCategory = params.userCategory ?? "STUDENT";
  const normalizedName = params.fullName.trim().toLowerCase().replace(/\s+/g, " ");
  const campus = db.prepare(`SELECT id, reg_number_pattern FROM campuses WHERE code = 'AURORA_BHONGIR'`).get() as
    | { id: string; reg_number_pattern: string }
    | undefined;

  const campusId = campus?.id ?? "11111111-1111-4111-8111-111111111111";

  // Flow B: Visitors, Staff, Faculty, Security, Vendors, and Others create their account with Name + Category
  if (category !== "STUDENT") {
    const profileId = generateUuid();
    const passwordHash = hashPassword(params.password);
    const accessCode = generateCampusAccessCode(category);
    const emailClean = params.email?.trim() || null;

    db.prepare(
      `INSERT INTO profiles
         (id, campus_id, student_registry_id, role, user_category, access_code, full_name, full_name_normalized, institutional_email, account_status, aurora_verified, password_hash)
       VALUES (?, ?, NULL, 'STUDENT', ?, ?, ?, ?, ?, 'ACTIVE', 0, ?)`
    ).run(
      profileId,
      campusId,
      category,
      accessCode,
      params.fullName.trim(),
      normalizedName,
      emailClean,
      passwordHash
    );

    const token = signSessionToken({
      sub: profileId,
      role: "STUDENT",
      campusId,
      accountStatus: "ACTIVE",
    });

    logSecurityAudit({
      actorUserId: profileId,
      eventType: "NON_STUDENT_ACCOUNT_CREATED",
      targetType: "profile",
      targetId: profileId,
      ipAddress: params.ipAddress,
      metadata: { category, accessCode },
    });

    return {
      ok: true as const,
      statusCode: 201,
      requiresAdminApproval: false,
      verificationChannel: "DIRECT_ACCESS" as const,
      accessId: accessCode,
      token,
      user: {
        id: profileId,
        campusId,
        role: "STUDENT" as UserRole,
        userCategory: category,
        accessCode,
        fullName: params.fullName.trim(),
        institutionalEmail: emailClean,
        accountStatus: "ACTIVE" as AccountStatus,
        auroraVerified: false,
      },
      message: `${category} account created! Your Campus Access ID is ${accessCode}.`,
    };
  }

  // Flow A: Student registration with University Registration Number format
  if (!params.registrationNumber) {
    return {
      ok: false as const,
      statusCode: 400,
      message: "University registration number is required for student accounts.",
    };
  }

  let normalized: string;
  try {
    normalized = validateRegNumberSyntax(params.registrationNumber, campus?.reg_number_pattern);
  } catch {
    logSecurityAudit({
      eventType: "REGISTER_REJECTED_INVALID_FORMAT",
      targetType: "student_registry",
      targetId: maskRegNumber(params.registrationNumber),
      ipAddress: params.ipAddress,
    });
    return { ok: false as const, statusCode: 400, message: GENERIC_REGISTER_REJECT };
  }

  const regDigest = hashRegNumber(normalized);

  const registryRow = db
    .prepare(
      `SELECT id, campus_id, institutional_email, registered_mobile_masked, full_name_official,
              eligibility_status, account_status, verification_status
       FROM student_registry WHERE registration_number_digest = ?`
    )
    .get(regDigest) as
    | {
        id: string;
        campus_id: string;
        institutional_email: string | null;
        registered_mobile_masked: string | null;
        full_name_official: string;
        eligibility_status: string;
        account_status: AccountStatus;
        verification_status: string;
      }
    | undefined;

  // If already in registry, enforce eligibility and duplicate checks
  if (registryRow) {
    if (registryRow.eligibility_status !== "ELIGIBLE") {
      logSecurityAudit({
        eventType: "REGISTER_REJECTED_INELIGIBLE",
        targetType: "student_registry",
        targetId: registryRow.id,
        ipAddress: params.ipAddress,
        metadata: { eligibility_status: registryRow.eligibility_status },
      });
      return { ok: false as const, statusCode: 400, message: GENERIC_REGISTER_REJECT };
    }

    const existingProfile = db
      .prepare(`SELECT id, account_status FROM profiles WHERE student_registry_id = ?`)
      .get(registryRow.id) as { id: string; account_status: AccountStatus } | undefined;

    if (existingProfile) {
      logSecurityAudit({
        eventType: "REGISTER_REJECTED_DUPLICATE",
        targetType: "student_registry",
        targetId: registryRow.id,
        ipAddress: params.ipAddress,
      });
      return { ok: false as const, statusCode: 400, message: GENERIC_REGISTER_REJECT };
    }

    const profileId = generateUuid();
    const passwordHash = hashPassword(params.password);
    const hasInstitutionalContact = Boolean(registryRow.institutional_email || registryRow.registered_mobile_masked);
    const nextVerificationStatus = hasInstitutionalContact ? "OTP_PENDING" : "ADMIN_PENDING";
    const channel: "EMAIL" | "MOBILE" | "ADMIN_REVIEW" = registryRow.institutional_email
      ? "EMAIL"
      : registryRow.registered_mobile_masked
        ? "MOBILE"
        : "ADMIN_REVIEW";

    db.prepare(
      `INSERT INTO profiles
         (id, campus_id, student_registry_id, role, user_category, access_code, full_name, full_name_normalized, institutional_email, account_status, aurora_verified, password_hash)
       VALUES (?, ?, ?, 'STUDENT', 'STUDENT', ?, ?, ?, ?, 'PENDING_VERIFICATION', 0, ?)`
    ).run(
      profileId,
      registryRow.campus_id,
      registryRow.id,
      normalized,
      params.fullName.trim(),
      normalizedName,
      registryRow.institutional_email,
      passwordHash
    );

    db.prepare(
      `UPDATE student_registry
       SET account_status = 'PENDING_VERIFICATION', verification_status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextVerificationStatus, registryRow.id);

    let devOtpPreview: string | undefined;

    if (hasInstitutionalContact) {
      const otp = generateNumericOtp(6);
      const otpId = generateUuid();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      db.prepare(
        `INSERT INTO auth_otps (id, student_registry_id, purpose, otp_hash, delivery_channel, expires_at)
         VALUES (?, ?, 'REGISTRATION', ?, ?, ?)`
      ).run(otpId, registryRow.id, hashOtp(otp), channel, expiresAt);

      const emailResult = await sendOptionalEmail(
        registryRow.institutional_email,
        "FINDR Aurora Campus — Verify Your Registration",
        `Your FINDR verification code is: ${otp}\nThis code expires in 15 minutes.`
      );

      if (!emailResult.sent && env.NODE_ENV !== "production") {
        devOtpPreview = otp;
      }
    }

    logSecurityAudit({
      actorUserId: profileId,
      eventType: "REGISTER_INITIATED",
      targetType: "profile",
      targetId: profileId,
      ipAddress: params.ipAddress,
      metadata: { channel, nextVerificationStatus },
    });

    return {
      ok: true as const,
      statusCode: 201,
      requiresAdminApproval: !hasInstitutionalContact,
      verificationChannel: channel,
      accessId: normalized,
      message: hasInstitutionalContact
        ? "Registration created. Complete OTP verification using your institutional contact."
        : "Registration submitted for campus administrator verification.",
      ...(devOtpPreview ? { devOtpPreview } : {}),
    };
  }

  // Self-service student ID creation when the ID conforms to official Aurora University format (e.g. 252U1Rxxxx)
  const newRegistryId = generateUuid();
  const profileId = generateUuid();
  const passwordHash = hashPassword(params.password);
  const institutionalEmail = params.email?.trim() || `${normalized.toLowerCase()}@aurora.edu.in`;

  db.prepare(
    `INSERT INTO student_registry
       (id, campus_id, registration_number_digest, registration_number_masked, institutional_email,
        full_name_official, eligibility_status, account_status, verification_status)
     VALUES (?, ?, ?, ?, ?, ?, 'ELIGIBLE', 'ACTIVE', 'VERIFIED')`
  ).run(
    newRegistryId,
    campusId,
    regDigest,
    maskRegNumber(normalized),
    institutionalEmail,
    params.fullName.trim()
  );

  db.prepare(
    `INSERT INTO profiles
       (id, campus_id, student_registry_id, role, user_category, access_code, full_name, full_name_normalized, institutional_email, account_status, aurora_verified, password_hash)
     VALUES (?, ?, ?, 'STUDENT', 'STUDENT', ?, ?, ?, ?, 'ACTIVE', 1, ?)`
  ).run(
    profileId,
    campusId,
    newRegistryId,
    normalized,
    params.fullName.trim(),
    normalizedName,
    institutionalEmail,
    passwordHash
  );

  const token = signSessionToken({
    sub: profileId,
    role: "STUDENT",
    campusId,
    accountStatus: "ACTIVE",
  });

  logSecurityAudit({
    actorUserId: profileId,
    eventType: "STUDENT_SELF_CREATED_ID",
    targetType: "profile",
    targetId: profileId,
    ipAddress: params.ipAddress,
    metadata: { maskedReg: maskRegNumber(normalized) },
  });

  return {
    ok: true as const,
    statusCode: 201,
    requiresAdminApproval: false,
    verificationChannel: "DIRECT_ACCESS" as const,
    accessId: normalized,
    token,
    user: {
      id: profileId,
      campusId,
      role: "STUDENT" as UserRole,
      userCategory: "STUDENT" as UserCategory,
      accessCode: normalized,
      fullName: params.fullName.trim(),
      institutionalEmail,
      accountStatus: "ACTIVE" as AccountStatus,
      auroraVerified: true,
    },
    message: `Student ID ${normalized} created and activated!`,
  };
}

export function verifyRegistrationOtp(params: {
  registrationNumber: string;
  otp: string;
  ipAddress?: string;
}) {
  const db = getDb();
  const normalized = validateRegNumberSyntax(params.registrationNumber);
  const regDigest = hashRegNumber(normalized);

  const registryRow = db
    .prepare(`SELECT id, campus_id FROM student_registry WHERE registration_number_digest = ?`)
    .get(regDigest) as { id: string; campus_id: string } | undefined;

  if (!registryRow) {
    return { ok: false as const, statusCode: 400, message: "Invalid or expired verification code." };
  }

  const otpRow = db
    .prepare(
      `SELECT id, otp_hash, attempts, expires_at
       FROM auth_otps
       WHERE student_registry_id = ? AND purpose = 'REGISTRATION' AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(registryRow.id) as
    | { id: string; otp_hash: string; attempts: number; expires_at: string }
    | undefined;

  if (!otpRow || otpRow.attempts >= 5 || new Date(otpRow.expires_at).getTime() < Date.now()) {
    logSecurityAudit({
      eventType: "OTP_VERIFY_FAILED_EXPIRED_OR_LOCKED",
      targetType: "student_registry",
      targetId: registryRow.id,
      ipAddress: params.ipAddress,
    });
    return { ok: false as const, statusCode: 400, message: "Invalid or expired verification code." };
  }

  if (hashOtp(params.otp) !== otpRow.otp_hash) {
    db.prepare(`UPDATE auth_otps SET attempts = attempts + 1 WHERE id = ?`).run(otpRow.id);
    logSecurityAudit({
      eventType: "OTP_VERIFY_FAILED_MISMATCH",
      targetType: "student_registry",
      targetId: registryRow.id,
      ipAddress: params.ipAddress,
    });
    return { ok: false as const, statusCode: 400, message: "Invalid or expired verification code." };
  }

  db.prepare(`UPDATE auth_otps SET consumed_at = datetime('now') WHERE id = ?`).run(otpRow.id);

  db.prepare(
    `UPDATE student_registry
     SET account_status = 'ACTIVE', verification_status = 'VERIFIED', updated_at = datetime('now')
     WHERE id = ?`
  ).run(registryRow.id);

  db.prepare(
    `UPDATE profiles
     SET account_status = 'ACTIVE', aurora_verified = 1, updated_at = datetime('now')
     WHERE student_registry_id = ?`
  ).run(registryRow.id);

  const profile = db
    .prepare(
      `SELECT id, campus_id, role, user_category, access_code, full_name, institutional_email, account_status, aurora_verified
       FROM profiles WHERE student_registry_id = ?`
    )
    .get(registryRow.id) as {
    id: string;
    campus_id: string;
    role: UserRole;
    user_category: UserCategory;
    access_code: string | null;
    full_name: string;
    institutional_email: string | null;
    account_status: AccountStatus;
    aurora_verified: number;
  };

  const token = signSessionToken({
    sub: profile.id,
    role: profile.role,
    campusId: profile.campus_id,
    accountStatus: profile.account_status,
  });

  logSecurityAudit({
    actorUserId: profile.id,
    eventType: "REGISTER_VERIFIED_ACTIVE",
    targetType: "profile",
    targetId: profile.id,
    ipAddress: params.ipAddress,
  });

  return {
    ok: true as const,
    token,
    user: {
      id: profile.id,
      campusId: profile.campus_id,
      role: profile.role,
      userCategory: profile.user_category || "STUDENT",
      accessCode: profile.access_code ?? null,
      fullName: profile.full_name,
      institutionalEmail: profile.institutional_email,
      accountStatus: profile.account_status,
      auroraVerified: Boolean(profile.aurora_verified),
    },
  };
}

interface LoginProfileRow {
  id: string;
  campus_id: string;
  role: UserRole;
  user_category: UserCategory;
  access_code: string | null;
  full_name: string;
  institutional_email: string | null;
  account_status: AccountStatus;
  aurora_verified: number;
  password_hash: string;
  student_registry_id: string | null;
}

export function loginWithCredentials(params: {
  registrationNumber?: string;
  fullName?: string;
  userCategory?: UserCategory;
  password?: string;
  otp?: string;
  ipAddress?: string;
}) {
  const db = getDb();

  let candidates: LoginProfileRow[] = [];

  if (params.registrationNumber && params.registrationNumber.trim().length > 0) {
    const normalized = normalizeRegNumber(params.registrationNumber);
    const regDigest = hashRegNumber(normalized);

    const byRegOrAccess = db
      .prepare(
        `SELECT p.id, p.campus_id, p.role, p.user_category, p.access_code, p.full_name, p.institutional_email,
                p.account_status, p.aurora_verified, p.password_hash, p.student_registry_id
         FROM profiles p
         LEFT JOIN student_registry sr ON sr.id = p.student_registry_id
         WHERE sr.registration_number_digest = ? OR UPPER(p.access_code) = ?`
      )
      .all(regDigest, normalized) as unknown as LoginProfileRow[];

    candidates = byRegOrAccess;
  } else if (params.fullName && params.userCategory) {
    const normName = params.fullName.trim().toLowerCase().replace(/\s+/g, " ");
    candidates = db
      .prepare(
        `SELECT p.id, p.campus_id, p.role, p.user_category, p.access_code, p.full_name, p.institutional_email,
                p.account_status, p.aurora_verified, p.password_hash, p.student_registry_id
         FROM profiles p
         WHERE p.full_name_normalized = ? AND p.user_category = ?`
      )
      .all(normName, params.userCategory) as unknown as LoginProfileRow[];
  }

  if (candidates.length === 0) {
    logSecurityAudit({
      eventType: "LOGIN_FAILED_UNKNOWN_IDENTIFIER",
      targetType: "auth",
      targetId: params.registrationNumber ? maskRegNumber(params.registrationNumber) : params.userCategory || "UNKNOWN",
      ipAddress: params.ipAddress,
    });
    return { ok: false as const, statusCode: 401, message: "Invalid credentials." };
  }

  let matchedRow: LoginProfileRow | null = null;
  for (const row of candidates) {
    if (params.password && verifyPassword(params.password, row.password_hash)) {
      matchedRow = row;
      break;
    }
    if (params.otp && row.student_registry_id) {
      const otpRow = db
        .prepare(
          `SELECT id, otp_hash, attempts, expires_at
           FROM auth_otps
           WHERE student_registry_id = ? AND purpose = 'LOGIN_OTP' AND consumed_at IS NULL
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(row.student_registry_id) as
        | { id: string; otp_hash: string; attempts: number; expires_at: string }
        | undefined;

      if (
        otpRow &&
        otpRow.attempts < 5 &&
        new Date(otpRow.expires_at).getTime() >= Date.now() &&
        hashOtp(params.otp) === otpRow.otp_hash
      ) {
        db.prepare(`UPDATE auth_otps SET consumed_at = datetime('now') WHERE id = ?`).run(otpRow.id);
        matchedRow = row;
        break;
      } else if (otpRow) {
        db.prepare(`UPDATE auth_otps SET attempts = attempts + 1 WHERE id = ?`).run(otpRow.id);
      }
    }
  }

  if (!matchedRow) {
    logSecurityAudit({
      actorUserId: candidates[0].id,
      eventType: "LOGIN_FAILED_BAD_SECRET",
      targetType: "profile",
      targetId: candidates[0].id,
      ipAddress: params.ipAddress,
    });
    return { ok: false as const, statusCode: 401, message: "Invalid credentials." };
  }

  if (matchedRow.account_status !== "ACTIVE") {
    logSecurityAudit({
      actorUserId: matchedRow.id,
      eventType: "LOGIN_BLOCKED_ACCOUNT_STATUS",
      targetType: "profile",
      targetId: matchedRow.id,
      ipAddress: params.ipAddress,
      metadata: { account_status: matchedRow.account_status },
    });
    return {
      ok: false as const,
      statusCode: 403,
      message: `Account access is restricted (${matchedRow.account_status}). Please contact campus administration.`,
      accountStatus: matchedRow.account_status,
    };
  }

  const token = signSessionToken({
    sub: matchedRow.id,
    role: matchedRow.role,
    campusId: matchedRow.campus_id,
    accountStatus: matchedRow.account_status,
  });

  logSecurityAudit({
    actorUserId: matchedRow.id,
    eventType: "LOGIN_SUCCEEDED",
    targetType: "profile",
    targetId: matchedRow.id,
    ipAddress: params.ipAddress,
  });

  return {
    ok: true as const,
    token,
    user: {
      id: matchedRow.id,
      campusId: matchedRow.campus_id,
      role: matchedRow.role,
      userCategory: matchedRow.user_category || "STUDENT",
      accessCode: matchedRow.access_code ?? null,
      fullName: matchedRow.full_name,
      institutionalEmail: matchedRow.institutional_email,
      accountStatus: matchedRow.account_status,
      auroraVerified: Boolean(matchedRow.aurora_verified),
    },
  };
}

export async function requestPasswordReset(params: {
  registrationNumber: string;
  ipAddress?: string;
}) {
  const db = getDb();
  const normalized = validateRegNumberSyntax(params.registrationNumber);
  const regDigest = hashRegNumber(normalized);

  const row = db
    .prepare(
      `SELECT p.id, p.institutional_email, p.student_registry_id, p.account_status
       FROM profiles p
       JOIN student_registry sr ON sr.id = p.student_registry_id
       WHERE sr.registration_number_digest = ?`
    )
    .get(regDigest) as
    | { id: string; institutional_email: string | null; student_registry_id: string; account_status: AccountStatus }
    | undefined;

  if (!row || row.account_status === "REVOKED") {
    return {
      ok: true as const,
      message: "If an eligible account matches that identifier, a password reset code has been dispatched.",
    };
  }

  const otp = generateNumericOtp(6);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO auth_otps (id, student_registry_id, purpose, otp_hash, delivery_channel, expires_at)
     VALUES (?, ?, 'PASSWORD_RESET', ?, 'EMAIL', ?)`
  ).run(generateUuid(), row.student_registry_id, hashOtp(otp), expiresAt);

  const emailResult = await sendOptionalEmail(
    row.institutional_email,
    "FINDR Password Reset Code",
    `Your password reset code is ${otp}. Valid for 15 minutes.`
  );

  logSecurityAudit({
    actorUserId: row.id,
    eventType: "PASSWORD_RESET_REQUESTED",
    targetType: "profile",
    targetId: row.id,
    ipAddress: params.ipAddress,
  });

  return {
    ok: true as const,
    message: "If an eligible account matches that identifier, a password reset code has been dispatched.",
    ...(!emailResult.sent && env.NODE_ENV !== "production" ? { devOtpPreview: otp } : {}),
  };
}

export function confirmPasswordReset(params: {
  registrationNumber: string;
  otp: string;
  newPassword: string;
  ipAddress?: string;
}) {
  const db = getDb();
  const normalized = validateRegNumberSyntax(params.registrationNumber);
  const regDigest = hashRegNumber(normalized);

  const row = db
    .prepare(
      `SELECT p.id, p.student_registry_id
       FROM profiles p
       JOIN student_registry sr ON sr.id = p.student_registry_id
       WHERE sr.registration_number_digest = ?`
    )
    .get(regDigest) as { id: string; student_registry_id: string } | undefined;

  if (!row) {
    return { ok: false as const, statusCode: 400, message: "Invalid or expired reset code." };
  }

  const otpRow = db
    .prepare(
      `SELECT id, otp_hash, attempts, expires_at
       FROM auth_otps
       WHERE student_registry_id = ? AND purpose = 'PASSWORD_RESET' AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(row.student_registry_id) as
    | { id: string; otp_hash: string; attempts: number; expires_at: string }
    | undefined;

  if (!otpRow || otpRow.attempts >= 5 || new Date(otpRow.expires_at).getTime() < Date.now()) {
    return { ok: false as const, statusCode: 400, message: "Invalid or expired reset code." };
  }

  if (hashOtp(params.otp) !== otpRow.otp_hash) {
    db.prepare(`UPDATE auth_otps SET attempts = attempts + 1 WHERE id = ?`).run(otpRow.id);
    return { ok: false as const, statusCode: 400, message: "Invalid or expired reset code." };
  }

  db.prepare(`UPDATE auth_otps SET consumed_at = datetime('now') WHERE id = ?`).run(otpRow.id);
  db.prepare(`UPDATE profiles SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hashPassword(params.newPassword),
    row.id
  );

  logSecurityAudit({
    actorUserId: row.id,
    eventType: "PASSWORD_RESET_CONFIRMED",
    targetType: "profile",
    targetId: row.id,
    ipAddress: params.ipAddress,
  });

  return { ok: true as const, message: "Password updated successfully. You may now sign in." };
}

export async function updateStudentStatusByAdmin(params: {
  adminUserId: string;
  registryOrProfileId: string;
  nextStatus: AccountStatus;
  reason?: string;
  ipAddress?: string;
}) {
  const db = getDb();
  const reg = db
    .prepare(`SELECT id FROM student_registry WHERE id = ?`)
    .get(params.registryOrProfileId) as { id: string } | undefined;

  let registryId = reg?.id;
  if (!registryId) {
    const prof = db
      .prepare(`SELECT student_registry_id FROM profiles WHERE id = ?`)
      .get(params.registryOrProfileId) as { student_registry_id: string } | undefined;
    registryId = prof?.student_registry_id;
  }

  if (!registryId) {
    return { ok: false as const, statusCode: 404, message: "Student record not found." };
  }

  const verifiedFlag = params.nextStatus === "ACTIVE" ? 1 : 0;
  const regVerStatus = params.nextStatus === "ACTIVE" ? "VERIFIED" : "UNCLAIMED";

  db.prepare(
    `UPDATE student_registry
     SET account_status = ?, verification_status = CASE WHEN ? = 'ACTIVE' THEN 'VERIFIED' ELSE verification_status END, updated_at = datetime('now')
     WHERE id = ?`
  ).run(params.nextStatus, params.nextStatus, registryId);

  const profile = db
    .prepare(`SELECT id FROM profiles WHERE student_registry_id = ?`)
    .get(registryId) as { id: string } | undefined;

  if (profile) {
    db.prepare(
      `UPDATE profiles
       SET account_status = ?, aurora_verified = CASE WHEN ? = 'ACTIVE' THEN 1 ELSE aurora_verified END, updated_at = datetime('now')
       WHERE id = ?`
    ).run(params.nextStatus, params.nextStatus, profile.id);

    await createNotification({
      userId: profile.id,
      type: "ACCOUNT_STATUS_CHANGED",
      title: `Account Status: ${params.nextStatus}`,
      message: params.reason
        ? `An administrator updated your account status to ${params.nextStatus}: ${params.reason}`
        : `An administrator updated your university account status to ${params.nextStatus}.`,
      actionUrl: "/profile",
      sendEmail: true,
    });
  }

  logSecurityAudit({
    actorUserId: params.adminUserId,
    eventType: "ADMIN_UPDATED_STUDENT_STATUS",
    targetType: "student_registry",
    targetId: registryId,
    ipAddress: params.ipAddress,
    metadata: { nextStatus: params.nextStatus, reason: params.reason ?? null, verifiedFlag, regVerStatus },
  });

  return { ok: true as const, registryId, accountStatus: params.nextStatus };
}
