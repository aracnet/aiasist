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
  await transporter.sendMail({
    from: fromAddress,
    to: user.smtpUser,
    subject: "Test Email — SMTP Configuration",
    html: `<p>Hello,</p><p>This is a test email confirming your SMTP settings are configured correctly.</p><p>If you received this message, your email account is working properly.</p><p><small>Sent from your app at ${new Date().toLocaleString()}</small></p>`,
  });
}

export async function sendQuoteByEmail(
  user: Pick<User, "smtpHost" | "smtpPort" | "smtpUser" | "smtpPass" | "smtpFrom">,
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

  await transporter.sendMail({
    from: fromAddress,
    to: toAddresses,
    ...(options.bcc ? { bcc: options.bcc } : {}),
    subject: options.subject,
    html: options.htmlBody,
    attachments: [
      {
        filename: options.pdfFilename,
        content: options.pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  });
}
