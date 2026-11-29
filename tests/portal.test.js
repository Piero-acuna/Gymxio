import { describe, it, expect } from 'vitest'
import { run } from '../api/portal.js'
import { fakeDb } from './helpers/fakeDb.js'

const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
const mas = (n) => { const d = new Date(hoy + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const req = (body) => ({ method: 'POST', headers: { 'x-forwarded-for': '7.7.7.7' }, body })
const sembrar = (member = {}, rpcs = {}, extra = {}) => fakeDb({
  members: [{ id: 7, gym_id: 1, name: 'Luis Quispe', plan_name: 'Mensual', start_date: mas(-10), end_date: mas(20), qr_token: 'abc', portal_token: 'tok', ...member }],
  gyms: [{ id: 1, name: 'Iron Fit', phone: '987654321', address: 'Av. Lima 1', warn_days: 7 }],
  classes: [{ id: 1, gym_id: 1, name: 'Yoga', days: 'Lun / Mar / Mié / Jue / Vie / Sáb / Dom', at_time: '23:59:00', coach: 'Lucía', capacity: 2, sort: 1 }],
  class_bookings: [{ id: 50, gym_id: 1, class_id: 1, member_id: 7, day: mas(1), status: 'espera' }, { id: 51, gym_id: 1, class_id: 1, member_id: 9, day: mas(1), status: 'confirmada' }, { id: 52, gym_id: 1, class_id: 1, member_id: 8, day: mas(2), status: 'confirmada' }],
  attendance: [{ member_id: 7, day: mas(-1) }, { member_id: 7, day: mas(-3) }, { member_id: 8, day: mas(-2) }],
  ...extra,
}, rpcs)

describe('portal del miembro', () => {
  it('muestra su carnet, su estado y su asistencia', async () => {
    const r = await run(req({ action: 'get', token: 'tok' }), sembrar())
    expect(r.gym).toMatchObject({ name: 'Iron Fit', phone: '987654321' })
    expect(r.member).toMatchObject({ name: 'Luis Quispe', status: 'ok', days_left: 20 })
    expect(r.qr).toBe('GYMXIO:7:abc')
    expect(r.attendance).toEqual({ last30: 2, recent: [mas(-1), mas(-3)] })
  })
  it('lista las clases de los próximos días con cupos y mi reserva', async () => {
    const r = await run(req({ action: 'get', token: 'tok' }), sembrar())
    const manana = r.slots.find((s) => s.day === mas(1))
    expect(manana).toMatchObject({ name: 'Yoga', at_time: '23:59', capacity: 2, taken: 1, mine: { id: 50, status: 'espera' }, blocked: false })
    expect(r.slots.find((s) => s.day === mas(2)).mine).toBeNull()
    expect(r.slots.find((s) => s.day === mas(2)).taken).toBe(1) // no cuenta las reservas de otros como mías
  })
  it('marca como vencido y bloquea las fechas que su membresía no cubre', async () => {
    const r = await run(req({ action: 'get', token: 'tok' }), sembrar({ end_date: mas(2) }))
    expect(r.slots.find((s) => s.day === mas(2)).blocked).toBe(false)
    expect(r.slots.find((s) => s.day === mas(3)).blocked).toBe(true)
    const v = await run(req({ action: 'get', token: 'tok' }), sembrar({ end_date: mas(-3) }))
    expect(v.member.status).toBe('bad')
    expect(v.slots.every((s) => s.blocked)).toBe(true)
  })
  it('un enlace inventado no sirve y cuenta como intento fallido', async () => {
    const db = sembrar()
    await expect(run(req({ action: 'get', token: 'falso' }), db)).rejects.toMatchObject({ status: 404 })
    expect(db.calls.some((c) => c[0] === 'rate_limit_hit' && c[1].p_key === 'portalfail:7.7.7.7')).toBe(true)
  })
  it('bloquea tras demasiados enlaces incorrectos', async () => {
    const db = sembrar({}, { rate_limit_blocked: () => ({ data: true, error: null }) })
    await expect(run(req({ action: 'get', token: 'tok' }), db)).rejects.toMatchObject({ status: 429 })
  })
  it('reserva con los datos del dueño del enlace, nunca de otro', async () => {
    const db = sembrar({}, { book_class_server: () => ({ data: 'confirmada', error: null }) })
    await run(req({ action: 'book', token: 'tok', class_id: '1', day: mas(3), member_id: 999 }), db)
    expect(db.calls.find((c) => c[0] === 'book_class_server')[1]).toEqual({ p_gym: 1, p_class: 1, p_member: 7, p_day: mas(3) })
  })
  it('cancela solo reservas propias', async () => {
    const db = sembrar({}, { cancel_booking_server: () => ({ data: null, error: null }) })
    await run(req({ action: 'cancel', token: 'tok', booking_id: 50 }), db)
    expect(db.calls.find((c) => c[0] === 'cancel_booking_server')[1]).toEqual({ p_gym: 1, p_booking: 50, p_member: 7 })
  })
  it('devuelve el motivo si la base rechaza la reserva', async () => {
    const db = sembrar({}, { book_class_server: () => ({ data: null, error: { message: 'Tu membresía no está vigente para esa fecha.' } }) })
    await expect(run(req({ action: 'book', token: 'tok', class_id: 1, day: mas(3) }), db)).rejects.toMatchObject({ status: 422, message: /vigente/ })
  })
  it('valida la acción y la fecha', async () => {
    await expect(run(req({ action: 'borrar', token: 'tok' }), sembrar())).rejects.toMatchObject({ status: 400 })
    await expect(run(req({ action: 'book', token: 'tok', class_id: 1, day: 'mañana' }), sembrar())).rejects.toMatchObject({ status: 400 })
  })
})

describe('avisos del portal', () => {
  it('muestra la preferencia actual', async () => {
    expect((await run(req({ action: 'get', token: 'tok' }), sembrar({ notify_consent: true }))).notify).toBe(true)
    expect((await run(req({ action: 'get', token: 'tok' }), sembrar())).notify).toBe(false)
  })
  it('el miembro acepta o deja de recibir avisos', async () => {
    const db = sembrar({ notify_consent: false })
    expect((await run(req({ action: 'prefs', token: 'tok', enabled: true }), db)).notify).toBe(true)
    expect(db.tables.members[0].notify_consent).toBe(true)
    expect(db.tables.members[0].notify_consent_at).toBeTruthy()
    expect((await run(req({ action: 'prefs', token: 'tok', enabled: false }), db)).notify).toBe(false)
    expect(db.tables.members[0].notify_consent).toBe(false)
  })
  it('solo acepta un valor booleano claro', async () => {
    const db = sembrar({ notify_consent: true })
    await run(req({ action: 'prefs', token: 'tok', enabled: 'si' }), db)
    expect(db.tables.members[0].notify_consent).toBe(false)
  })
})
