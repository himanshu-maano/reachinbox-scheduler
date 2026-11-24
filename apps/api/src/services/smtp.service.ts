import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: false,
  auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

export async function sendEmail(input: {
  fromEmail: string;
  fromName: string;
  to: string;
  subject: string;
  body: string;
}) {
  const result = await transport.sendMail({
    from: `${input.fromName} <${input.fromEmail}>`,
    to: input.to,
    subject: input.subject,
    text: input.body,
  });
  return { messageId: result.messageId, previewUrl: nodemailer.getTestMessageUrl(result) ?? null };
}
