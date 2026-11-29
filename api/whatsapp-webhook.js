// /api/whatsapp-webhook · lo llama Meta.
//   GET   verificación del webhook (WHATSAPP_VERIFY_TOKEN)
//   POST  mensajes entrantes firmados (WHATSAPP_APP_SECRET): si alguien responde BAJA, deja de recibir avisos
import { createHmac, timingSafeEqual } from 'node:crypto'
import { admin } from './_lib.js'
import { OPT_OUT } from './_reminder.js'

export const config = { api: { bodyParser: false } } // la firma se calcula sobre el cuerpo exacto, sin procesar

async function rawBody(req) {
  if (req.rawBody !== undefined) return Buffer.from(req.rawBody)
  const chunks = []
  for await (const c of req) chunks.push(Buffer.from(c))
  return Buffer.concat(chunks)
}

export function validSignature(body, header, secret) {
  if (!secret || !String(header || '').startsWith('sha256=')) return false
  const mine = Buffer.from(createHmac('sha256', secret).update(body).digest('hex'))
  const theirs = Buffer.from(String(header).slice(7))
  return mine.length === theirs.length && timingSafeEqual(mine, theirs)
}

/** Aplica las bajas del mensaje. Devuelve cuántos miembros quedaron sin avisos. */
export async function processWebhook(db, payload) {
  let n = 0
  for (const entry of payload.entry || []) for (const change of entry.changes || []) for (const msg of change.value?.messages || []) {
    if (!OPT_OUT.test(msg.text?.body || msg.button?.text || '')) continue
    const key = String(msg.from || '').replace(/\D/g, '').slice(-9)
    if (key.length < 9) continue
    const { data } = await db.from('members').update({ notify_consent: false, notify_consent_at: new Date().toISOString() }).eq('phone_key', key).select('id')
    n += data?.length || 0
  }
  return n
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const q = req.query || Object.fromEntries(new URL(req.url || '/', 'http://x').searchParams)
      const ok = q['hub.mode'] === 'subscribe' && process.env.WHATSAPP_VERIFY_TOKEN && q['hub.verify_token'] === process.env.WHATSAPP_VERIFY_TOKEN
      if (!ok) return res.status(403).json({ error: 'Token no válido.' })
      res.status(200)
      res.setHeader('Content-Type', 'text/plain')
      return res.end(String(q['hub.challenge'] || ''))
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' })
    const body = await rawBody(req)
    if (!validSignature(body, req.headers['x-hub-signature-256'], process.env.WHATSAPP_APP_SECRET)) return res.status(401).json({ error: 'Firma no válida.' })
    let payload
    try { payload = JSON.parse(body.toString('utf8') || '{}') } catch { return res.status(400).json({ error: 'Cuerpo no válido.' }) }
    return res.status(200).json({ ok: true, optedOut: await processWebhook(admin(), payload) })
  } catch (e) {
    console.error('whatsapp-webhook:', e.message)
    return res.status(500).json({ error: 'Error interno.' }) // Meta reintenta
  }
}
