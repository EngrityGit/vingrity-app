import nodemailer from 'nodemailer';
import { getSetting } from './settings';

export const APP_URL = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');

let transporter: nodemailer.Transporter | null = null;
function getTransport() {
  if (transporter) return transporter;
  if (!process.env.SMTP_HOST) return null;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transporter;
}

export async function companyName(): Promise<string> {
  const c = await getSetting<{ name?: string }>('company', {});
  return c.name || 'Vingrity NDT & Technical Inc.';
}

function layout(name: string, title: string, bodyHtml: string, cta?: { label: string; url: string }) {
  return `<!doctype html><html><body style="margin:0;background:#ecf0f8;font-family:Arial,Helvetica,sans-serif;color:#1b1b1b">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
    <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;max-width:560px">
      <tr><td style="background:#1b1b1b;padding:18px 28px;color:#ffffff;font-size:15px;letter-spacing:.3px">${name}</td></tr>
      <tr><td style="padding:28px">
        <h1 style="font-size:20px;margin:0 0 14px;font-weight:600">${title}</h1>
        <div style="font-size:15px;line-height:1.6;color:#333">${bodyHtml}</div>
        ${cta ? `<p style="margin:26px 0 8px"><a href="${cta.url}" style="background:#0071fe;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px;font-size:15px;display:inline-block">${cta.label}</a></p>
        <p style="font-size:12px;color:#777;word-break:break-all">If the button does not work, copy this link into your browser:<br>${cta.url}</p>` : ''}
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}

export async function sendMail(opts: { to: string; subject: string; title: string; html: string; cta?: { label: string; url: string } }) {
  const html = layout(await companyName(), opts.title, opts.html, opts.cta);
  const t = getTransport();
  if (!t) {
    console.log(`[mail:not-configured] to=${opts.to} subject="${opts.subject}"${opts.cta ? ` link=${opts.cta.url}` : ''}`);
    return { sent: false };
  }
  try {
    await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER || 'no-reply@vingrity.com', to: opts.to, subject: opts.subject, html });
    return { sent: true };
  } catch (err) {
    console.error('[mail:error]', (err as Error).message);
    return { sent: false };
  }
}

export const mailConfigured = () => !!process.env.SMTP_HOST;
