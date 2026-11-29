// Canales de envío: correo (SMTP o Resend) y WhatsApp (API oficial de Meta, WhatsApp Business Cloud API).
// Todo se configura con variables de entorno del servidor; ver docs/CANALES.md.
import nodemailer from 'nodemailer'

const env = (k) => process.env[k] || ''

/** Qué canales están listos en este servidor (sin revelar ningún secreto). */
export function channels() {
  const email = !!(env('MAIL_FROM') && (env('SMTP_HOST') || env('RESEND_API_KEY')))
  return { email, emailVia: !email ? null : env('SMTP_HOST') ? 'smtp' : 'resend', whatsapp: !!(env('WHATSAPP_TOKEN') && env('WHATSAPP_PHONE_ID') && env('WHATSAPP_TEMPLATE')) }
}

/** Envía un correo de texto. Nunca lanza: devuelve { ok, error? }. */
export async function sendEmail({ to, subject, text }) {
  const from = env('MAIL_FROM')
  if (!from) return { ok: false, error: 'Falta MAIL_FROM en el servidor.' }
  try {
    if (env('SMTP_HOST')) {
      const transport = nodemailer.createTransport({
        host: env('SMTP_HOST'), port: Number(env('SMTP_PORT') || 587), secure: env('SMTP_SECURE') === 'true',
        auth: env('SMTP_USER') ? { user: env('SMTP_USER'), pass: env('SMTP_PASS') } : undefined,
        connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
      })
      await transport.sendMail({ from, to, subject, text })
      return { ok: true }
    }
    if (env('RESEND_API_KEY')) {
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [to], subject, text }) })
      return r.ok ? { ok: true } : { ok: false, error: `Resend respondió ${r.status}` }
    }
    return { ok: false, error: 'No hay proveedor de correo configurado (SMTP_HOST o RESEND_API_KEY).' }
  } catch (e) { return { ok: false, error: e.message } }
}

/** Número en formato internacional sin "+": 9 dígitos = Perú (51). null si no sirve. */
export function toWaNumber(phone) {
  const d = String(phone || '').replace(/\D/g, '')
  const n = d.length === 9 ? '51' + d : d
  return n.length >= 10 && n.length <= 15 ? n : null
}

/**
 * Envía una plantilla aprobada por Meta con las variables {{1}}..{{n}} en el cuerpo.
 * Un negocio solo puede iniciar conversaciones con plantillas aprobadas, y la persona debe haber dado su permiso.
 * Nunca lanza: devuelve { ok, id?, error? }.
 */
export async function sendWhatsApp({ to, vars }) {
  const number = toWaNumber(to)
  if (!number) return { ok: false, error: 'El teléfono no es válido para WhatsApp.' }
  if (!channels().whatsapp) return { ok: false, error: 'WhatsApp no está configurado en el servidor.' }
  // Meta no admite saltos de línea, tabulaciones ni más de 4 espacios seguidos dentro de una variable
  const parameters = vars.map((v) => ({ type: 'text', text: String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 1000) || '-' }))
  const body = { messaging_product: 'whatsapp', to: number, type: 'template', template: { name: env('WHATSAPP_TEMPLATE'), language: { code: env('WHATSAPP_LANG') || 'es' }, components: [{ type: 'body', parameters }] } }
  const url = `${env('WHATSAPP_API_URL') || 'https://graph.facebook.com'}/${env('WHATSAPP_API_VERSION') || 'v26.0'}/${env('WHATSAPP_PHONE_ID')}/messages`
  try {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    return r.ok ? { ok: true, id: j.messages?.[0]?.id } : { ok: false, error: j.error?.message || `WhatsApp respondió ${r.status}` }
  } catch (e) { return { ok: false, error: e.message } }
}
