import nodemailer from 'nodemailer';

export function escapar(s: string) {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export function enlaceInterno(ruta: string) {
  const base = process.env.LATEX_LAN_URL || process.env.LATEX_URL;
  if (!base) throw Error('LATEX_URL');
  const url = new URL(ruta, base);
  if (url.protocol !== 'https:' || url.origin !== new URL(base).origin) throw Error('HTTPS');
  return url;
}

export function correoActivo() {
  const base = process.env.LATEX_LAN_URL || process.env.LATEX_URL;
  return (
    process.env.LATEX_SMTP_ACTIVO === '1' &&
    !!base?.startsWith('https://') &&
    !!process.env.SMTP_HOST &&
    !!process.env.SMTP_USER &&
    !!process.env.SMTP_PASS
  );
}

function correoLocal() {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass, SMTP_CA_BASE64 } = process.env;
  const port = Number(process.env.SMTP_PORT || '465');
  if (!correoActivo() || !host || !user || !pass || !Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('SMTP');
  const transporte = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user, pass },
    tls: SMTP_CA_BASE64 ? { ca: Buffer.from(SMTP_CA_BASE64, 'base64') } : undefined,
    connectionTimeout: 8000,
    greetingTimeout: 6000,
    socketTimeout: 12000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return { user, transporte };
}

export async function verificarLocal() {
  const { transporte } = correoLocal();
  await transporte.verify();
}

export async function enviarLocal(mensaje: {
  to: { name: string; address: string };
  subject: string;
  text: string;
  html: string;
}) {
  const { user, transporte } = correoLocal();
  const result = await transporte.sendMail({
    from: { name: 'LaTeX Local', address: user },
    ...mensaje,
  });
  if (!result.accepted.length) throw Error('SMTP');
}
