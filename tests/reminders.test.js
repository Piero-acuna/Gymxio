import { describe, it, expect } from 'vitest'
import { DEFAULT_TEMPLATE, expiryPhrase, fillTemplate, waLink } from '../api/_reminder.js'
import handler, { runReminders } from '../api/cron-reminders.js'
import { fakeDb } from './helpers/fakeDb.js'

const today = '2026-11-20'

describe('mensajes de recordatorio', () => {
  it('dice cuándo vence', () => {
    expect(expiryPhrase('2026-11-25', today)).toBe('vence el 25/11/2026')
    expect(expiryPhrase('2026-11-20', today)).toBe('vence hoy')
    expect(expiryPhrase('2026-11-17', today)).toBe('venció el 17/11/2026')
  })
  it('rellena la plantilla con el primer nombre', () => {
    expect(fillTemplate(null, { name: 'Luis Quispe', gym: 'Iron Fit', expiry: 'vence hoy', link: 'https://x/mi#t' })).toBe('Hola Luis, te escribimos de Iron Fit. Tu membresía vence hoy. Renueva y revisa tu carnet aquí: https://x/mi#t')
    expect(fillTemplate('Hola {nombre}!', { name: 'Ana Torres' })).toBe('Hola Ana!')
    expect(DEFAULT_TEMPLATE).toContain('{enlace}')
  })
  it('arma el enlace de WhatsApp para un celular peruano', () => {
    expect(waLink('987 654 321', 'Hola mundo')).toBe('https://wa.me/51987654321?text=Hola%20mundo')
    expect(waLink('+51 987654321', 'x')).toContain('wa.me/51987654321')
  })
  it('rechaza teléfonos que no sirven', () => {
    expect(waLink('12345', 'x')).toBeNull()
    expect(waLink('', 'x')).toBeNull()
  })
})

describe('recordatorios automáticos (correo y WhatsApp)', () => {
  const sembrar = (gym1 = { email_reminders: true, whatsapp_reminders: false }) => fakeDb({
    gyms: [{ id: 1, name: 'Iron Fit', reminder_message: null, ...gym1 }, { id: 2, name: 'Otro Gym', email_reminders: false, whatsapp_reminders: false }],
    members: [
      { id: 1, gym_id: 1, name: 'Ana Uno', email: 'ana@x.com', phone: '987654321', end_date: '2026-11-23', portal_token: 't1', notify_consent: true },
      { id: 2, gym_id: 1, name: 'Beto Dos', email: 'beto@x.com', phone: '911111111', end_date: '2026-11-20', portal_token: 't2', notify_consent: true },
      { id: 3, gym_id: 1, name: 'Caro Tres', email: 'caro@x.com', phone: '922222222', end_date: '2026-11-17', portal_token: 't3', notify_consent: true },
      { id: 4, gym_id: 1, name: 'Dani Cuatro', email: 'dani@x.com', phone: '933333333', end_date: '2026-11-25', portal_token: 't4', notify_consent: true }, // aún no toca
      { id: 5, gym_id: 1, name: 'Eva Cinco', email: null, phone: null, end_date: '2026-11-23', portal_token: 't5', notify_consent: true }, // sin contacto
      { id: 6, gym_id: 1, name: 'Gus Seis', email: 'gus@x.com', phone: '944444444', end_date: '2026-11-23', portal_token: 't6', notify_consent: false }, // no autorizó
      { id: 7, gym_id: 2, name: 'Fito Siete', email: 'fito@x.com', phone: '955555555', end_date: '2026-11-23', portal_token: 't7', notify_consent: true },
    ],
  })
  const envios = () => { const e = [], w = []; return { e, w, email: async (m) => { e.push(m); return { ok: true } }, whatsapp: async (m) => { w.push(m); return { ok: true } } } }
  const todo = { email: true, whatsapp: true }

  it('por correo: 3 días antes, el día que vence y 3 días después; solo a quien autorizó y tiene correo', async () => {
    const db = sembrar(), c = envios()
    expect(await runReminders(db, { ...c, on: todo, today, appUrl: 'https://gymxio.test' })).toEqual({ sent: 3, email: 3, whatsapp: 0, skipped: 2, errors: [] })
    expect(c.e.map((m) => m.to).sort()).toEqual(['ana@x.com', 'beto@x.com', 'caro@x.com'])
    expect(c.e.find((m) => m.to === 'ana@x.com').subject).toBe('Iron Fit: tu membresía vence el 23/11/2026')
    expect(c.e.find((m) => m.to === 'ana@x.com').text).toContain('https://gymxio.test/mi#t1')
    expect(c.e.find((m) => m.to === 'caro@x.com').subject).toContain('venció')
    expect(c.w).toHaveLength(0)
  })
  it('por WhatsApp: usa la plantilla aprobada con las 4 variables', async () => {
    const c = envios()
    const out = await runReminders(sembrar({ email_reminders: false, whatsapp_reminders: true }), { ...c, on: todo, today, appUrl: 'https://gymxio.test' })
    expect(out).toMatchObject({ sent: 3, whatsapp: 3, email: 0 })
    expect(c.w.find((m) => m.to === '987654321').vars).toEqual(['Ana', 'Iron Fit', 'vence el 23/11/2026', 'https://gymxio.test/mi#t1'])
  })
  it('con los dos canales envía por ambos y no repite ninguno', async () => {
    const db = sembrar({ email_reminders: true, whatsapp_reminders: true }), c = envios()
    expect(await runReminders(db, { ...c, on: todo, today })).toMatchObject({ sent: 6, email: 3, whatsapp: 3 })
    expect(await runReminders(db, { ...c, on: todo, today })).toMatchObject({ sent: 0 })
    expect(c.e).toHaveLength(3)
    expect(c.w).toHaveLength(3)
  })
  it('respeta qué canales tiene listos el servidor', async () => {
    const c = envios()
    expect(await runReminders(sembrar({ email_reminders: true, whatsapp_reminders: true }), { ...c, on: { email: false, whatsapp: true }, today })).toMatchObject({ email: 0, whatsapp: 3 })
  })
  it('un envío fallido no se da por enviado y se reporta', async () => {
    const db = sembrar(), c = envios()
    const out = await runReminders(db, { email: async () => ({ ok: false, error: 'SMTP caído' }), whatsapp: c.whatsapp, on: todo, today })
    expect(out.sent).toBe(0)
    expect(out.errors[0]).toMatch(/SMTP caído/)
    expect(db.tables.reminders_log ?? []).toHaveLength(0)
    expect((await runReminders(db, { ...c, on: todo, today })).sent).toBe(3)
  })
  it('el endpoint exige la clave del cron', async () => {
    const res = () => { const o = {}; return { o, status(c) { o.code = c; return this }, json(b) { o.body = b } } }
    delete process.env.CRON_SECRET
    let r = res(); await handler({ headers: {} }, r); expect(r.o.code).toBe(503)
    process.env.CRON_SECRET = 'clave'
    r = res(); await handler({ headers: { authorization: 'Bearer otra' } }, r); expect(r.o.code).toBe(401)
    delete process.env.CRON_SECRET
  })
})
