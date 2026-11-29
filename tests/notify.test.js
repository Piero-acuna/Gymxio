import { describe, it, expect } from 'vitest'
import { run } from '../api/notify.js'
import { fakeDb } from './helpers/fakeDb.js'

const auth = { authorization: 'Bearer tok' }
const req = (body, headers = auth) => ({ method: 'POST', headers: { host: 'gymxio.test', ...headers }, body })
const miembro = (extra) => ({ id: 7, gym_id: 1, name: 'Luis Quispe', email: 'luis@x.com', phone: '987654321', end_date: '2026-11-25', portal_token: 'tok7', notify_consent: true, ...extra })
const sembrar = (role = 'owner', permissions = [], members = [miembro()]) => fakeDb({
  profiles: [{ user_id: 'u1', gym_id: 1, role, permissions }],
  gyms: [{ id: 1, name: 'Iron Fit', reminder_message: null }],
  members: [...members, { ...miembro({ id: 99, gym_id: 2 }) }],
}, { __users: { tok: { id: 'u1' } } })
const deps = (over = {}) => { const calls = []; return { calls, channels: { email: true, whatsapp: true }, email: async (m) => { calls.push(['email', m]); return { ok: true } }, whatsapp: async (m) => { calls.push(['whatsapp', m]); return { ok: true } }, ...over } }

describe('api/notify: estado de los canales', () => {
  it('exige sesión y permiso', async () => {
    await expect(run(req({ action: 'status' }, {}), sembrar(), deps())).rejects.toMatchObject({ status: 401 })
    await expect(run(req({ action: 'status' }), sembrar('trainer', ['attendance']), deps())).rejects.toMatchObject({ status: 403 })
  })
  it('informa qué canales están listos', async () => {
    expect(await run(req({ action: 'status' }), sembrar(), deps({ channels: { email: true, whatsapp: false } }))).toEqual({ channels: { email: true, whatsapp: false } })
  })
})

describe('api/notify: enviar un aviso', () => {
  it('envía por correo y WhatsApp con el enlace del portal', async () => {
    const d = deps()
    const r = await run(req({ action: 'send', member_id: 7 }), sembrar(), d)
    expect(r).toEqual({ ok: true, results: { email: 'enviado', whatsapp: 'enviado' } })
    const [, mail] = d.calls.find((c) => c[0] === 'email')
    expect(mail.to).toBe('luis@x.com')
    expect(mail.text).toContain('https://gymxio.test/mi#tok7')
    expect(mail.text).toMatch(/desactívalos/)
    const [, w] = d.calls.find((c) => c[0] === 'whatsapp')
    expect(w.to).toBe('987654321')
    expect(w.vars[0]).toBe('Luis')
    expect(w.vars[1]).toBe('Iron Fit')
    expect(w.vars[3]).toBe('https://gymxio.test/mi#tok7')
  })
  it('usa solo los canales que el miembro tiene', async () => {
    const d = deps()
    const r = await run(req({ action: 'send', member_id: 7 }), sembrar('owner', [], [miembro({ email: null })]), d)
    expect(r.results).toEqual({ whatsapp: 'enviado' })
    expect(d.calls.map((c) => c[0])).toEqual(['whatsapp'])
  })
  it('no envía si el miembro no autorizó los avisos', async () => {
    const d = deps()
    await expect(run(req({ action: 'send', member_id: 7 }), sembrar('owner', [], [miembro({ notify_consent: false })]), d)).rejects.toMatchObject({ status: 400, message: /no autorizó/ })
    expect(d.calls).toHaveLength(0)
  })
  it('no envía a miembros de otro gimnasio', async () => {
    await expect(run(req({ action: 'send', member_id: 99 }), sembrar(), deps())).rejects.toMatchObject({ status: 404 })
  })
  it('avisa si no hay ningún canal disponible', async () => {
    await expect(run(req({ action: 'send', member_id: 7 }), sembrar(), deps({ channels: { email: false, whatsapp: false } }))).rejects.toMatchObject({ status: 400, message: /canal/ })
  })
  it('informa el error de cada canal', async () => {
    const r = await run(req({ action: 'send', member_id: 7 }), sembrar(), deps({ whatsapp: async () => ({ ok: false, error: 'Template name does not exist' }) }))
    expect(r).toEqual({ ok: true, results: { email: 'enviado', whatsapp: 'Template name does not exist' } })
  })
  it('recepción con el permiso de miembros sí puede, sin él no', async () => {
    expect((await run(req({ action: 'send', member_id: 7 }), sembrar('reception', ['members.manage']), deps())).ok).toBe(true)
    await expect(run(req({ action: 'send', member_id: 7 }), sembrar('reception', ['attendance']), deps())).rejects.toMatchObject({ status: 403 })
  })
})

describe('api/notify: mensaje de prueba', () => {
  it('solo el dueño', async () => {
    await expect(run(req({ action: 'test', channel: 'email', to: 'a@b.com' }), sembrar('reception', ['members.manage']), deps())).rejects.toMatchObject({ status: 403 })
  })
  it('prueba el correo y WhatsApp', async () => {
    const d = deps()
    expect(await run(req({ action: 'test', channel: 'email', to: 'dueno@gym.com' }), sembrar(), d)).toEqual({ ok: true, error: undefined })
    expect(await run(req({ action: 'test', channel: 'whatsapp', to: '987654321' }), sembrar(), d)).toEqual({ ok: true, error: undefined })
    expect(d.calls.map((c) => c[0])).toEqual(['email', 'whatsapp'])
  })
  it('avisa si el canal no está configurado o no es válido', async () => {
    await expect(run(req({ action: 'test', channel: 'whatsapp', to: '987654321' }), sembrar(), deps({ channels: { email: true, whatsapp: false } }))).rejects.toMatchObject({ status: 400 })
    await expect(run(req({ action: 'test', channel: 'sms', to: '1' }), sembrar(), deps())).rejects.toMatchObject({ status: 400 })
  })
})
