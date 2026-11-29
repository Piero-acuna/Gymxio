import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import http from 'node:http'
import { SMTPServer } from 'smtp-server'
import { channels, sendEmail, sendWhatsApp, toWaNumber } from '../api/_channels.js'

const KEYS = ['MAIL_FROM', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'RESEND_API_KEY', 'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID', 'WHATSAPP_TEMPLATE', 'WHATSAPP_LANG', 'WHATSAPP_API_URL', 'WHATSAPP_API_VERSION']
let saved
beforeEach(() => { saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]])); KEYS.forEach((k) => delete process.env[k]) })
afterEach(() => { KEYS.forEach((k) => (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]))) })

const smtp = async () => {
  const got = []
  const server = new SMTPServer({
    authOptional: true, disabledCommands: ['STARTTLS'],
    onData(stream, session, done) {
      let raw = ''
      stream.on('data', (c) => (raw += c))
      stream.on('end', () => { got.push({ raw, from: session.envelope.mailFrom.address, to: session.envelope.rcptTo.map((r) => r.address) }); done() })
    },
  })
  const port = await new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.server.address().port)))
  return { got, port, close: () => new Promise((r) => server.close(r)) }
}
const meta = async (status = 200, reply = { messages: [{ id: 'wamid.123' }] }) => {
  const seen = []
  const server = http.createServer((req, res) => {
    let b = ''
    req.on('data', (c) => (b += c))
    req.on('end', () => { seen.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(b) }); res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(reply)) })
  })
  const port = await new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)))
  return { seen, port, close: () => new Promise((r) => server.close(r)) }
}
const wa = (port) => Object.assign(process.env, { WHATSAPP_TOKEN: 'tok', WHATSAPP_PHONE_ID: '555', WHATSAPP_TEMPLATE: 'recordatorio_membresia', WHATSAPP_API_URL: `http://127.0.0.1:${port}` })

describe('correo', () => {
  it('entrega un correo real por SMTP', async () => {
    const s = await smtp()
    Object.assign(process.env, { MAIL_FROM: 'Gymxio <avisos@gymxio.test>', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(s.port) })
    expect(channels()).toMatchObject({ email: true, emailVia: 'smtp' })
    const r = await sendEmail({ to: 'ana@correo.com', subject: 'Aviso de vencimiento', text: 'Hola Ana, tu membresia vence hoy.' })
    await s.close()
    expect(r).toEqual({ ok: true })
    expect(s.got).toHaveLength(1)
    expect(s.got[0]).toMatchObject({ from: 'avisos@gymxio.test', to: ['ana@correo.com'] })
    expect(s.got[0].raw).toContain('Subject: Aviso de vencimiento')
    expect(s.got[0].raw).toContain('Hola Ana, tu membresia vence hoy.')
  })
  it('informa el error si el servidor de correo no responde, sin lanzar', async () => {
    Object.assign(process.env, { MAIL_FROM: 'a@b.com', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1' })
    const r = await sendEmail({ to: 'x@y.com', subject: 's', text: 't' })
    expect(r.ok).toBe(false)
    expect(r.error).toBeTruthy()
  })
  it('sin proveedor configurado avisa qué falta', async () => {
    expect(channels().email).toBe(false)
    expect((await sendEmail({ to: 'x@y.com', subject: 's', text: 't' })).error).toMatch(/MAIL_FROM/)
    process.env.MAIL_FROM = 'a@b.com'
    expect((await sendEmail({ to: 'x@y.com', subject: 's', text: 't' })).error).toMatch(/proveedor/)
  })
})

describe('WhatsApp (API de Meta, servidor simulado)', () => {
  it('envía la plantilla con el formato que pide Meta', async () => {
    const m = await meta()
    wa(m.port)
    expect(channels().whatsapp).toBe(true)
    const r = await sendWhatsApp({ to: '987 654 321', vars: ['Luis', 'Iron\nFit', 'vence hoy', 'https://x.test/mi#abc'] })
    await m.close()
    expect(r).toEqual({ ok: true, id: 'wamid.123' })
    expect(m.seen[0].url).toBe('/v26.0/555/messages')
    expect(m.seen[0].auth).toBe('Bearer tok')
    expect(m.seen[0].body).toEqual({
      messaging_product: 'whatsapp', to: '51987654321', type: 'template',
      template: { name: 'recordatorio_membresia', language: { code: 'es' }, components: [{ type: 'body', parameters: [{ type: 'text', text: 'Luis' }, { type: 'text', text: 'Iron Fit' }, { type: 'text', text: 'vence hoy' }, { type: 'text', text: 'https://x.test/mi#abc' }] }] },
    })
  })
  it('devuelve el motivo que da Meta cuando rechaza el mensaje', async () => {
    const m = await meta(400, { error: { message: 'Template name does not exist' } })
    wa(m.port)
    const r = await sendWhatsApp({ to: '987654321', vars: ['a', 'b', 'c', 'd'] })
    await m.close()
    expect(r).toEqual({ ok: false, error: 'Template name does not exist' })
  })
  it('no llama a Meta con un teléfono inválido ni sin configurar', async () => {
    const m = await meta()
    wa(m.port)
    expect((await sendWhatsApp({ to: '123', vars: [] })).ok).toBe(false)
    KEYS.forEach((k) => delete process.env[k])
    expect((await sendWhatsApp({ to: '987654321', vars: [] })).error).toMatch(/configurado/)
    await m.close()
    expect(m.seen).toHaveLength(0)
  })
  it('normaliza teléfonos', () => {
    expect(toWaNumber('987654321')).toBe('51987654321')
    expect(toWaNumber('+51 987 654 321')).toBe('51987654321')
    expect(toWaNumber('999')).toBeNull()
  })
})
