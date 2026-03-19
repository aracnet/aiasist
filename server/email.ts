import nodemailer from "nodemailer";
import type { User } from "@shared/schema";

export interface SendEmailOptions {
  recipientEmail: string;
  subject: string;
  htmlBody: string;
  pdfBuffer: Buffer;
  pdfFilename: string;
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
    tls: {
      rejectUnauthorized: false,
    },
  });

  await transporter.verify();

  const fromAddress = user.smtpFrom
    ? `${user.smtpFrom} <${user.smtpUser}>`
    : user.smtpUser;

  await transporter.sendMail({
    from: fromAddress,
    to: options.recipientEmail,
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
