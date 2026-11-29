import { describe, it, expect, beforeEach } from 'vitest'
import { createHmac } from 'node:crypto'
import handler, { processWebhook, validSignature } from '../api/whatsapp-webhook.js'
import { fakeDb } from './helpers/fakeDb.js'

const SECRET = 'secreto-de-la-app'
const sign = (body, secret = SECRET) => 'sha256=' + createHmac('sha256', secret).update(body).digest('hex')
const res = () => { const o = { headers: {} }; return { o, status(c) { o.code = c; return this }, json(b) { o.body = b; return this }, setHeader(k, v) { o.headers[k] = v }, end(t) { o.text = t } } }
const post = (raw, headers) => ({ method: 'POST', headers, rawBody: raw, body: JSON.parse(raw) })
const mensaje = (from, body) => ({ entry: [{ changes: [{ value: { messages: [{ from, text: { body } }] } }] }] })

beforeEach(() => {
  Object.assign(process.env, { WHATSAPP_APP_SECRET: SECRET, WHATSAPP_VERIFY_TOKEN: 'verificar', SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_SERVICE_ROLE_KEY: 'x' })
})

describe('firma del webhook', () => {
  it('acepta la firma correcta y rechaza lo demás', () => {
    const body = Buffer.from('{"a":1}')
    expect(validSignature(body, sign(body), SECRET)).toBe(true)
    expect(validSignature(Buffer.from('{"a":2}'), sign(body), SECRET)).toBe(false)
    expect(validSignature(body, sign(body, 'otro'), SECRET)).toBe(false)
    expect(validSignature(body, undefined, SECRET)).toBe(false)
    expect(validSignature(body, sign(body), '')).toBe(false)
  })
})

describe('verificación de Meta (GET)', () => {
  it('responde el desafío con el token correcto', async () => {
    const r = res()
    await handler({ method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'verificar', 'hub.challenge': '1158201444' } }, r)
    expect(r.o).toMatchObject({ code: 200, text: '1158201444' })
  })
  it('rechaza un token incorrecto', async () => {
    const r = res()
    await handler({ method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'malo', 'hub.challenge': '1' } }, r)
    expect(r.o.code).toBe(403)
  })
})

describe('mensajes entrantes (POST)', () => {
  it('exige la firma', async () => {
    const raw = JSON.stringify({ entry: [] })
    let r = res(); await handler(post(raw, {}), r); expect(r.o.code).toBe(401)
    r = res(); await handler(post(raw, { 'x-hub-signature-256': sign('{"entry":[1]}') }), r); expect(r.o.code).toBe(401)
  })
  it('acepta un mensaje firmado', async () => {
    const raw = JSON.stringify({ entry: [] })
    const r = res(); await handler(post(raw, { 'x-hub-signature-256': sign(raw) }), r)
    expect(r.o).toMatchObject({ code: 200, body: { ok: true, optedOut: 0 } })
  })
})

describe('bajas por WhatsApp', () => {
  const sembrar = () => fakeDb({ members: [
    { id: 1, phone_key: '987654321', notify_consent: true },
    { id: 2, phone_key: '911111111', notify_consent: true },
    { id: 3, phone_key: '987654321', notify_consent: true }, // el mismo número en otro gimnasio
  ] })
  it('quita los avisos de quien responde BAJA, sea cual sea el formato del teléfono guardado', async () => {
    const db = sembrar()
    expect(await processWebhook(db, mensaje('51987654321', ' Baja. '))).toBe(2)
    expect(db.tables.members.map((m) => m.notify_consent)).toEqual([false, true, false])
  })
  it('acepta STOP y NO MÁS', async () => {
    for (const t of ['STOP', 'no más', 'No mas', 'cancelar avisos']) expect(await processWebhook(sembrar(), mensaje('51911111111', t))).toBe(1)
  })
  it('ignora cualquier otro mensaje', async () => {
    const db = sembrar()
    expect(await processWebhook(db, mensaje('51987654321', 'Hola, ¿a qué hora abren?'))).toBe(0)
    expect(await processWebhook(db, mensaje('51987654321', 'baja de peso, quiero un plan'))).toBe(0)
    expect(db.tables.members.every((m) => m.notify_consent)).toBe(true)
  })
})
