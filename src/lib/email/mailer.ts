import nodemailer from 'nodemailer';

export type OtpPurpose = 'signup' | 'password_reset' | 'legacy_completion';

export interface OtpEmailInput {
  to: string;
  code: string;
  purpose: OtpPurpose;
  expiresInMinutes?: number;
}

export interface OtpEmailContent {
  subject: string;
  text: string;
  html: string;
}

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
}

function getSmtpConfig(env: NodeJS.ProcessEnv = process.env): SmtpConfig {
  const host = env.SMTP_HOST?.trim();
  const user = env.SMTP_USER?.trim();
  const password = env.SMTP_PASS;
  const from = env.SMTP_FROM?.trim();
  const port = Number(env.SMTP_PORT ?? 587);

  if (!host || !user || !password || !from) {
    throw new Error(
      'SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM.'
    );
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be an integer between 1 and 65535.');
  }

  const secureSetting = env.SMTP_SECURE?.trim().toLowerCase();
  const secure = secureSetting === 'true' || (secureSetting !== 'false' && port === 465);

  return { host, port, secure, user, password, from };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

export function createOtpEmailContent({
  code,
  purpose,
  expiresInMinutes = 10,
}: Pick<OtpEmailInput, 'code' | 'purpose' | 'expiresInMinutes'>): OtpEmailContent {
  const subjects: Record<OtpPurpose, string> = {
    signup: 'Verify your CBT account email',
    password_reset: 'Reset your CBT account password',
    legacy_completion: 'Complete your CBT student account',
  };
  const subject = subjects[purpose];
  const safeCode = escapeHtml(code);
  const text = `${subject}\n\nYour one-time code is: ${code}\nIt expires in ${expiresInMinutes} minutes. If you did not request this code, you can ignore this email. Do not share the code with anyone.`;
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#172033;line-height:1.5"><h1 style="font-size:20px">${escapeHtml(subject)}</h1><p>Your one-time code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:5px">${safeCode}</p><p>This code expires in ${expiresInMinutes} minutes.</p><p>If you did not request this code, you can ignore this email. Do not share the code with anyone.</p></body></html>`;

  return { subject, text, html };
}

/**
 * Sends an OTP email from a Node.js route. Environment variables are read only
 * when a message is sent, so imports/builds don't fail when SMTP isn't configured.
 * Never log the recipient's OTP or SMTP credentials.
 */
export async function sendOtpEmail(input: OtpEmailInput): Promise<void> {
  const config = getSmtpConfig();
  const content = createOtpEmailContent(input);
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  await transporter.sendMail({
    from: config.from,
    to: input.to,
    subject: content.subject,
    text: content.text,
    html: content.html,
  });
}
