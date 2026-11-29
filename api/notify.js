// POST /api/notify · avisos por correo y WhatsApp desde la aplicación
//   status (members.manage)  qué canales están configurados en el servidor
//   send   (members.manage)  envía el aviso de vencimiento a un miembro que lo autorizó
//   test   (dueño)           envía un mensaje de prueba para comprobar la configuración
import { HttpError, handle, limit, originOf, requirePerm, requireStaff } from './_lib.js'
import { channels, sendEmail, sendWhatsApp } from './_channels.js'
import { expiryPhrase, fillTemplate, waVars } from './_reminder.js'

const hoyLima = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' })

export const run = async (req, db, deps = {}) => {
  const email = deps.email || sendEmail, whatsapp = deps.whatsapp || sendWhatsApp, on = deps.channels || channels()
  const b = req.body || {}

  if (b.action === 'status') {
    await requirePerm(req, db, 'members.manage')
    return { channels: on }
  }

  if (b.action === 'send') {
    const { gymId, user } = await requirePerm(req, db, 'members.manage')
    await limit(db, 'notify:' + user.id, 30, 60)
    const { data: m } = await db.from('members').select('id,name,email,phone,end_date,portal_token,notify_consent').eq('id', Number(b.member_id) || 0).eq('gym_id', gymId).maybeSingle()
    if (!m) throw new HttpError(404, 'Miembro no encontrado.')
    if (!m.notify_consent) throw new HttpError(400, 'Este miembro no autorizó recibir avisos. Márcalo en su ficha o usa el botón de WhatsApp manual.')
    const { data: g } = await db.from('gyms').select('name,reminder_message').eq('id', gymId).single()
    const expiry = m.end_date ? expiryPhrase(m.end_date, hoyLima()) : 'no está vigente'
    const link = `${process.env.APP_URL || originOf(req).origin}/mi#${m.portal_token}`
    const results = {}
    if (on.email && m.email) {
      const r = await email({ to: m.email, subject: `${g.name}: tu membresía ${expiry}`, text: `${fillTemplate(g.reminder_message, { name: m.name, gym: g.name, expiry, link })}\n\nSi no quieres recibir estos avisos, desactívalos desde tu portal: ${link}` })
      results.email = r.ok ? 'enviado' : r.error
    }
    if (on.whatsapp && m.phone) {
      const r = await whatsapp({ to: m.phone, vars: waVars({ name: m.name, gym: g.name, expiry, link }) })
      results.whatsapp = r.ok ? 'enviado' : r.error
    }
    if (!Object.keys(results).length) throw new HttpError(400, 'No hay un canal disponible: falta el correo o el teléfono del miembro, o el servidor no tiene configurado el envío.')
    return { ok: Object.values(results).includes('enviado'), results }
  }

  if (b.action === 'test') {
    const { gymId, user } = await requireStaff(req, db, ['owner'])
    await limit(db, 'notify-test:' + user.id, 5, 3600)
    const { data: g } = await db.from('gyms').select('name').eq('id', gymId).single()
    if (b.channel === 'email') {
      if (!on.email) throw new HttpError(400, 'El correo no está configurado en el servidor.')
      const r = await email({ to: String(b.to || '').trim(), subject: 'Prueba de Gymxio', text: `Este es un mensaje de prueba de ${g.name}. Si lo recibiste, el correo automático funciona.` })
      return { ok: r.ok, error: r.ok ? undefined : r.error }
    }
    if (b.channel === 'whatsapp') {
      if (!on.whatsapp) throw new HttpError(400, 'WhatsApp no está configurado en el servidor.')
      const r = await whatsapp({ to: b.to, vars: waVars({ name: 'Prueba', gym: g.name, expiry: 'vence hoy', link: process.env.APP_URL || originOf(req).origin }) })
      return { ok: r.ok, error: r.ok ? undefined : r.error }
    }
    throw new HttpError(400, 'Canal no válido.')
  }
  throw new HttpError(400, 'Acción no válida.')
}

export default handle(run)
