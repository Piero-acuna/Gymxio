// GET /api/cron-reminders · lo llama Vercel Cron todos los días (ver vercel.json).
// Envía un aviso 3 días antes del vencimiento, el día que vence y 3 días después, por correo y/o WhatsApp,
// solo a miembros que lo autorizaron, en los gimnasios que activaron cada canal. Cada aviso se envía una sola vez por canal.
import { admin } from './_lib.js'
import { channels, sendEmail, sendWhatsApp } from './_channels.js'
import { expiryPhrase, fillTemplate, waVars } from './_reminder.js'

const KINDS = [['antes', 3], ['hoy', 0], ['despues', -3]] // días entre hoy y la fecha de vencimiento
const hoyLima = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

export async function runReminders(db, { email = sendEmail, whatsapp = sendWhatsApp, on = channels(), today = hoyLima(), appUrl = '' } = {}) {
  const { data: all } = await db.from('gyms').select('id,name,reminder_message,email_reminders,whatsapp_reminders')
  const out = { sent: 0, email: 0, whatsapp: 0, skipped: 0, errors: [] }
  for (const g of (all || []).filter((x) => x.email_reminders || x.whatsapp_reminders)) {
    for (const [kind, offset] of KINDS) {
      const { data: members } = await db.from('members').select('id,name,email,phone,end_date,portal_token,notify_consent').eq('gym_id', g.id).eq('end_date', addDays(today, offset))
      for (const m of members || []) {
        if (!m.notify_consent) { out.skipped++; continue }
        const expiry = expiryPhrase(m.end_date, today), link = `${appUrl}/mi#${m.portal_token}`
        const jobs = []
        if (g.email_reminders && on.email && m.email) {
          jobs.push(['email', () => email({ to: m.email, subject: `${g.name}: tu membresía ${expiry}`, text: `${fillTemplate(g.reminder_message, { name: m.name, gym: g.name, expiry, link })}\n\nSi no quieres recibir estos avisos, desactívalos desde tu portal: ${link}` })])
        }
        if (g.whatsapp_reminders && on.whatsapp && m.phone) jobs.push(['whatsapp', () => whatsapp({ to: m.phone, vars: waVars({ name: m.name, gym: g.name, expiry, link }) })])
        if (!jobs.length) { out.skipped++; continue }
        for (const [channel, send] of jobs) {
          const { data: prev } = await db.from('reminders_log').select('id').eq('member_id', m.id).eq('kind', kind).eq('end_date', m.end_date).eq('channel', channel).maybeSingle()
          if (prev) continue
          const r = await send()
          if (!r.ok) { out.errors.push(`${m.name} (${channel}): ${r.error}`); continue } // sin registro: se reintenta mientras siga dentro de los días del aviso
          await db.from('reminders_log').insert({ gym_id: g.id, member_id: m.id, kind, end_date: m.end_date, channel })
          out.sent++; out[channel]++
        }
      }
    }
  }
  out.errors = out.errors.slice(0, 10)
  return out
}

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET
  if (!secret) return res.status(503).json({ error: 'Falta CRON_SECRET en el servidor.' })
  if (req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'No autorizado.' })
  try {
    const appUrl = process.env.APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '')
    res.status(200).json(await runReminders(admin(), { appUrl }))
  } catch (e) { res.status(500).json({ error: e.message }) }
}
