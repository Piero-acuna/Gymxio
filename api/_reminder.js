// Mensajes de recordatorio (WhatsApp y correo). Lo usan la interfaz y api/cron-reminders.js.
export const DEFAULT_TEMPLATE = 'Hola {nombre}, te escribimos de {gimnasio}. Tu membresía {vencimiento}. Renueva y revisa tu carnet aquí: {enlace}'
export const TEMPLATE_VARS = ['{nombre}', '{gimnasio}', '{vencimiento}', '{enlace}']

const fmt = (s) => s.split('-').reverse().join('/')

/** "vence el 25/11/2026", "vence hoy" o "venció el 10/11/2026". */
export function expiryPhrase(end, today) {
  const left = Math.round((Date.parse(end + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 864e5)
  return left < 0 ? `venció el ${fmt(end)}` : left === 0 ? 'vence hoy' : `vence el ${fmt(end)}`
}

export const fillTemplate = (tpl, v) => (tpl || DEFAULT_TEMPLATE)
  .replaceAll('{nombre}', String(v.name || '').trim().split(' ')[0])
  .replaceAll('{gimnasio}', v.gym || '')
  .replaceAll('{vencimiento}', v.expiry || '')
  .replaceAll('{enlace}', v.link || '')

/** Enlace de WhatsApp con el mensaje escrito. Acepta 9 dígitos (Perú) o número con código de país. null si no sirve. */
export function waLink(phone, text) {
  const d = String(phone || '').replace(/\D/g, '')
  const n = d.length === 9 ? '51' + d : d
  return n.length >= 10 && n.length <= 15 ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null
}

/** Texto exacto de la plantilla que se registra y aprueba en Meta (4 variables). Ver docs/CANALES.md. */
export const WHATSAPP_TEMPLATE_BODY = 'Hola {{1}}, te escribimos de {{2}}. Tu membresía {{3}}. Renueva y revisa tu carnet aquí: {{4}}'
export const WHATSAPP_TEMPLATE_FOOTER = 'Responde BAJA para no recibir más avisos.'

/** Variables de la plantilla, en orden: nombre, gimnasio, vencimiento, enlace. */
export const waVars = ({ name, gym, expiry, link }) => [String(name || '').trim().split(' ')[0] || 'hola', gym, expiry, link]

/** Respuestas con las que una persona pide no recibir más avisos. */
export const OPT_OUT = /^\s*(baja|stop|no\s+m[aá]s|cancelar\s+avisos?)\s*[.!]*\s*$/i
