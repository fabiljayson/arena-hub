import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { env } from '../config/env.js';

let transporter: Transporter | null = null;
if (env.EMAIL_PROVIDER === 'smtp') {
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT ?? 587,
    secure: (env.SMTP_PORT ?? 587) === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
}

interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Envoi d'email. En dev (EMAIL_PROVIDER=log), le contenu est écrit dans les logs
 * au lieu d'être envoyé — les liens de vérification/reset restent récupérables.
 */
export async function sendMail(mail: Mail): Promise<void> {
  if (!transporter) {
    console.log(`\n[email:log] to=${mail.to} subject="${mail.subject}"\n${mail.text}\n`);
    return;
  }
  await transporter.sendMail({ from: env.SMTP_FROM, ...mail });
}
