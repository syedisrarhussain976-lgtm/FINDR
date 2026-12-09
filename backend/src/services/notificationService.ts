import nodemailer from "nodemailer";
import { env } from "../config/env.js";
import { getDb } from "../db/database.js";
import { generateUuid } from "../utils/crypto.js";

export type NotificationType =
  | "POTENTIAL_MATCH"
  | "VERIFICATION_REQUESTED"
  | "VERIFICATION_SUCCESSFUL"
  | "VERIFICATION_UNSUCCESSFUL"
  | "FINDER_CONFIRMED_AVAILABILITY"
  | "HANDOVER_PROPOSED"
  | "HANDOVER_CONFIRMED"
  | "ITEM_RECOVERED"
  | "ACCOUNT_STATUS_CHANGED";

let transporter: nodemailer.Transporter | null = null;

function getMailTransporter(): nodemailer.Transporter | null {
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

export async function sendOptionalEmail(
  to: string | null | undefined,
  subject: string,
  text: string
): Promise<{ sent: boolean; channel: "smtp" | "skipped" }> {
  if (!to) return { sent: false, channel: "skipped" };
  const mailer = getMailTransporter();
  if (!mailer) return { sent: false, channel: "skipped" };

  try {
    await mailer.sendMail({
      from: env.SMTP_FROM,
      to,
      subject,
      text,
    });
    return { sent: true, channel: "smtp" };
  } catch {
    return { sent: false, channel: "skipped" };
  }
}

export async function createNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedMatchId?: string | null;
  relatedReportId?: string | null;
  actionUrl?: string | null;
  sendEmail?: boolean;
}): Promise<string> {
  const db = getDb();
  const id = generateUuid();

  db.prepare(
    `INSERT INTO notifications (id, user_id, type, title, message, related_match_id, related_report_id, action_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.userId,
    params.type,
    params.title,
    params.message,
    params.relatedMatchId ?? null,
    params.relatedReportId ?? null,
    params.actionUrl ?? null
  );

  if (params.sendEmail) {
    const profile = db
      .prepare(`SELECT institutional_email FROM profiles WHERE id = ?`)
      .get(params.userId) as { institutional_email: string | null } | undefined;
    if (profile?.institutional_email) {
      await sendOptionalEmail(
        profile.institutional_email,
        `[FINDR] ${params.title}`,
        `${params.message}\n\nOpen FINDR at ${env.FRONTEND_URL}${params.actionUrl ?? "/notifications"}`
      );
    }
  }

  return id;
}
