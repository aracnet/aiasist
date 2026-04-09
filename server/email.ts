import nodemailer from "nodemailer";
import type { User } from "@shared/schema";

export interface SendEmailOptions {
  recipientEmail: string | string[];
  subject: string;
  htmlBody: string;
  pdfBuffer: Buffer;
  pdfFilename: string;
  bcc?: string;
}

function buildEmailHtml(bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title></title>
</head>
<body style="margin:0;padding:0;background:#f9fafb;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#111827;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;padding:32px 0;">
  <tr>
    <td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;border:1px solid #e5e7eb;padding:32px;max-width:600px;width:100%;">
        <tr>
          <td style="line-height:1.7;color:#111827;">
            ${bodyHtml}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .trim();
}

function buildTransporter(user: Pick<User, "smtpHost" | "smtpPort" | "smtpUser" | "smtpPass">) {
  const port = user.smtpPort || 587;
  return nodemailer.createTransport({
    host: user.smtpHost!,
    port,
    secure: port === 465,
    auth: { user: user.smtpUser!, pass: user.smtpPass! },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
    tls: {
      rejectUnauthorized: false,
    },
  });
}

function buildFrom(smtpFrom: string | null | undefined, smtpUser: string) {
  if (smtpFrom && smtpFrom.trim()) {
    return { name: smtpFrom.trim(), address: smtpUser };
  }
  return smtpUser;
}

function buildSystemTransporter() {
  const host = process.env.SYSTEM_SMTP_HOST;
  const port = parseInt(process.env.SYSTEM_SMTP_PORT || "465");
  const user = process.env.SYSTEM_SMTP_USER;
  const pass = process.env.SYSTEM_SMTP_PASS;
  if (!host || !user || !pass) return null;
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
    tls: { rejectUnauthorized: false },
  });
}

export async function sendVerificationEmail(
  toEmail: string,
  verifyUrl: string,
): Promise<void> {
  const transporter = buildSystemTransporter();
  if (!transporter) {
    console.warn("[email] System SMTP not configured — skipping verification email");
    return;
  }
  const from = process.env.SYSTEM_SMTP_USER!;
  const html = buildEmailHtml(
    `<p>Welcome!</p><p>Please verify your email address to activate your account by clicking the button below:</p>
    <p style="text-align:center;margin:32px 0;"><a href="${verifyUrl}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:12px 28px;border-radius:6px;font-weight:600;font-size:15px;">Verify Email</a></p>
    <p>Or copy this link into your browser:<br><a href="${verifyUrl}">${verifyUrl}</a></p>
    <p style="color:#6b7280;font-size:13px;margin-top:24px;">This link expires in 24 hours. If you did not create an account, you can safely ignore this email.</p>`,
  );
  await transporter.sendMail({
    from,
    to: toEmail,
    subject: "Please verify your email address",
    html,
    text: `Welcome! Verify your email by visiting: ${verifyUrl}`,
  });
  console.log(`[email] Verification email sent to ${toEmail}`);
}

export async function testSmtpConnection(
  user: Pick<User, "smtpHost" | "smtpPort" | "smtpUser" | "smtpPass" | "smtpFrom">,
): Promise<void> {
  if (!user.smtpHost || !user.smtpUser || !user.smtpPass) {
    throw new Error("SMTP settings are not fully configured. Please save your settings first.");
  }

  const transporter = buildTransporter(user);
  await transporter.verify();

  const from = buildFrom(user.smtpFrom, user.smtpUser);
  const testHtml = buildEmailHtml(
    "<p>Hello,</p><p>This is a test email confirming your SMTP settings are configured correctly.</p><p>If you received this message, your email account is working properly.</p>",
  );

  const info = await transporter.sendMail({
    from,
    replyTo: from,
    to: user.smtpUser,
    subject: "Test Email — SMTP Configuration",
    html: testHtml,
    text: "This is a test email confirming your SMTP settings are configured correctly.",
  });

  console.log(`[email] Test email sent — messageId: ${info.messageId}, accepted: ${info.accepted?.join(", ")}, response: ${info.response}`);
}

export async function sendQuoteByEmail(
  user: Pick<User, "smtpHost" | "smtpPort" | "smtpUser" | "smtpPass" | "smtpFrom" | "emailSignature">,
  options: SendEmailOptions,
): Promise<void> {
  if (!user.smtpHost || !user.smtpUser || !user.smtpPass) {
    throw new Error("SMTP settings are not configured. Please add your SMTP credentials in Profile > Email (SMTP) Settings.");
  }

  const transporter = buildTransporter(user);
  await transporter.verify();

  const from = buildFrom(user.smtpFrom, user.smtpUser);

  const toAddresses = Array.isArray(options.recipientEmail)
    ? options.recipientEmail.join(", ")
    : options.recipientEmail;

  const fullHtml = buildEmailHtml(options.htmlBody);
  const plainText = htmlToText(options.htmlBody);

  const info = await transporter.sendMail({
    from,
    replyTo: from,
    to: toAddresses,
    ...(options.bcc ? { bcc: options.bcc } : {}),
    subject: options.subject,
    html: fullHtml,
    text: plainText,
    attachments: [
      {
        filename: options.pdfFilename,
        content: options.pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  });

  console.log(`[email] Quote email sent to ${toAddresses} — messageId: ${info.messageId}, accepted: ${info.accepted?.join(", ")}, rejected: ${info.rejected?.join(", ")}, response: ${info.response}`);

  if (info.rejected && info.rejected.length > 0) {
    throw new Error(`The following recipients were rejected by the mail server: ${info.rejected.join(", ")}`);
  }
}
