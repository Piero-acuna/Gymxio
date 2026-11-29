// POST /api/portal · portal del miembro con su enlace personal (/mi#TOKEN): ver su carnet y reservar clases
import { HttpError, clientIp, handle, hit, isBlocked, limit } from './_lib.js'

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const hoyLima = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
const horaLima = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Lima', hour12: false }).slice(0, 8)
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const diff = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5)
const diaDe = (s) => DIAS[new Date(s + 'T12:00:00Z').getUTCDay()]

async function snapshot(db, m, gym) {
  const today = hoyLima(), now = horaLima()
  const [classes, bookings, visits] = await Promise.all([
    db.from('classes').select('id,name,days,at_time,coach,capacity').eq('gym_id', m.gym_id).order('sort'),
    db.from('class_bookings').select('id,class_id,member_id,day,status').eq('gym_id', m.gym_id).gte('day', today).lte('day', addDays(today, 7)),
    db.from('attendance').select('day').eq('member_id', m.id).gte('day', addDays(today, -30)).order('day', { ascending: false }),
  ])
  const left = m.end_date ? diff(today, m.end_date) : -1
  const slots = []
  for (let i = 0; i <= 7; i++) {
    const day = addDays(today, i), ab = diaDe(day)
    for (const c of classes.data || []) {
      if (!c.days.includes(ab) || (i === 0 && c.at_time <= now)) continue
      const same = (bookings.data || []).filter((b) => b.class_id === c.id && b.day === day)
      const mine = same.find((b) => b.member_id === m.id)
      slots.push({
        class_id: c.id, name: c.name, coach: c.coach, day, at_time: c.at_time.slice(0, 5), capacity: c.capacity,
        taken: same.filter((b) => b.status === 'confirmada').length, mine: mine ? { id: mine.id, status: mine.status } : null,
        blocked: !m.end_date || m.end_date < day, // la membresía no cubre ese día
      })
    }
  }
  slots.sort((a, b) => (a.day + a.at_time < b.day + b.at_time ? -1 : 1))
  const days = (visits.data || []).map((v) => v.day)
  return {
    gym: { name: gym.name, phone: gym.phone || '', address: gym.address || '' },
    member: { name: m.name, plan_name: m.plan_name, start_date: m.start_date, end_date: m.end_date, days_left: left, status: left < 0 ? 'bad' : left <= (gym.warn_days || 7) ? 'warn' : 'ok' },
    qr: `GYMXIO:${m.id}:${m.qr_token}`,
    notify: !!m.notify_consent,
    attendance: { last30: days.length, recent: days.slice(0, 8) },
    slots,
  }
}

export const run = async (req, db) => {
  const ip = clientIp(req)
  await limit(db, 'portal:' + ip, 90, 60)
  if (await isBlocked(db, 'portalfail:' + ip, 20, 600)) throw new HttpError(429, 'Demasiados intentos con un enlace incorrecto. Espera unos minutos.')
  const b = req.body || {}
  if (!['get', 'book', 'cancel', 'prefs'].includes(b.action)) throw new HttpError(400, 'Acción no válida.')

  const { data: m } = await db.from('members').select('id,gym_id,name,plan_name,start_date,end_date,qr_token,notify_consent').eq('portal_token', String(b.token || '')).maybeSingle()
  if (!m) { await hit(db, 'portalfail:' + ip, 20, 600); throw new HttpError(404, 'Enlace no válido. Pide uno nuevo en recepción.') }
  const { data: gym } = await db.from('gyms').select('name,phone,address,warn_days').eq('id', m.gym_id).single()

  if (b.action === 'book') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.day))) throw new HttpError(400, 'Fecha no válida.')
    const { error } = await db.rpc('book_class_server', { p_gym: m.gym_id, p_class: Number(b.class_id), p_member: m.id, p_day: b.day })
    if (error) throw new HttpError(422, error.message)
  }
  if (b.action === 'cancel') {
    const { error } = await db.rpc('cancel_booking_server', { p_gym: m.gym_id, p_booking: Number(b.booking_id), p_member: m.id }) // solo cancela las suyas
    if (error) throw new HttpError(422, error.message)
  }
  if (b.action === 'prefs') { // el miembro acepta o deja de recibir avisos
    const enabled = b.enabled === true
    const { error } = await db.from('members').update({ notify_consent: enabled, notify_consent_at: new Date().toISOString() }).eq('id', m.id)
    if (error) throw new HttpError(500, 'No se pudo guardar tu preferencia.')
    m.notify_consent = enabled
  }
  return snapshot(db, m, gym)
}

export default handle(run)
