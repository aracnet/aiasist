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

function buildEmailHtml(bodyHtml: string, signatureHtml: string): string {
  const sig = signatureHtml
    ? `<div style="margin-top:24px;padding-top:16px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:13px;">${signatureHtml}</div>`
    : "";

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
            ${sig}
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

export async function testSmtpConnection(
  user: Pick<User, "smtpHost" | "smtpPort" | "smtpUser" | "smtpPass" | "smtpFrom">,
): Promise<void> {
  if (!user.smtpHost || !user.smtpUser || !user.smtpPass) {
    throw new Error("SMTP settings are not fully configured. Please save your settings first.");
  }

  const transporter = nodemailer.createTransport({
    host: user.smtpHost,
    port: user.smtpPort || 587,
    secure: (user.smtpPort || 587) === 465,
    auth: { user: user.smtpUser, pass: user.smtpPass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  });

  await transporter.verify();

  const fromAddress = user.smtpFrom ? `${user.smtpFrom} <${user.smtpUser}>` : user.smtpUser;
  const testHtml = buildEmailHtml(
    "<p>Hello,</p><p>This is a test email confirming your SMTP settings are configured correctly.</p><p>If you received this message, your email account is working properly.</p>",
    "",
  );
  await transporter.sendMail({
    from: fromAddress,
    to: user.smtpUser,
    subject: "Test Email — SMTP Configuration",
    html: testHtml,
    text: "This is a test email confirming your SMTP settings are configured correctly.",
  });
}

export async function sendQuoteByEmail(
  user: Pick<User, "smtpHost" | "smtpPort" | "smtpUser" | "smtpPass" | "smtpFrom" | "emailSignature">,
  options: SendEmailOptions,
): Promise<void> {
  if (!user.smtpHost || !user.smtpUser || !user.smtpPass) {
    throw new Error("SMTP settings are not configured. Please add your SMTP credentials in Profile > Email (SMTP) Settings.");
  }

  const transporter = nodemailer.createTransport({
    host: user.smtpHost,
    port: user.smtpPort || 587,
    secure: (user.smtpPort || 587) === 465,
    auth: {
      user: user.smtpUser,
      pass: user.smtpPass,
    },
  });

  await transporter.verify();

  const fromAddress = user.smtpFrom
    ? `${user.smtpFrom} <${user.smtpUser}>`
    : user.smtpUser;

  const toAddresses = Array.isArray(options.recipientEmail)
    ? options.recipientEmail.join(", ")
    : options.recipientEmail;

  const fullHtml = buildEmailHtml(options.htmlBody, user.emailSignature || "");
  const plainText = htmlToText(options.htmlBody);

  await transporter.sendMail({
    from: fromAddress,
    replyTo: fromAddress,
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
}
