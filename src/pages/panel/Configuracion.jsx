import { useEffect, useState } from 'react'
import { notifyApi, rotateDeviceKey, updateGym } from '../../lib/api'
import { useRun } from '../../hooks/useAsync'
import { useToast } from '../../context/ToastContext'
import Field from '../../components/ui/Field'
import QrImage from '../../components/QrImage'
import { DEFAULT_TEMPLATE, TEMPLATE_VARS, WHATSAPP_TEMPLATE_BODY, WHATSAPP_TEMPLATE_FOOTER, fillTemplate } from '../../../api/_reminder.js'

const MODES = [
  ['none', 'Solo QR', 'Los miembros ingresan con el QR de su carnet.'],
  ['phone', 'Celular del miembro', 'Huella o rostro del propio teléfono. Se vincula una vez y luego ingresa desde /acceso.'],
  ['device', 'Equipos biométricos', 'Lectores de huella o rostro instalados en el gimnasio. Cada miembro tiene un ID para registrarlo en el equipo.'],
]

export default function Configuracion({ gym }) {
  const { info, reload } = gym
  const run = useRun(reload)
  const toast = useToast()
  const [mode, setMode] = useState(info.biometric_mode)
  const [key, setKey] = useState('')
  const [msg, setMsg] = useState(info.reminder_message || DEFAULT_TEMPLATE)
  const [ch, setCh] = useState(null)
  const [test, setTest] = useState({ channel: 'email', to: '' })
  useEffect(() => { notifyApi({ action: 'status' }).then((r) => setCh(r.channels)).catch(() => setCh(null)) }, [])
  const base = window.location.origin

  const save = (e) => {
    e.preventDefault()
    const v = Object.fromEntries(new FormData(e.target))
    run(() => updateGym(info.id, { name: v.name.trim(), phone: v.phone.trim() || null, address: v.address.trim() || null, warn_days: +v.warn_days }), 'Configuración guardada')
  }
  const saveReminders = (e) => {
    e.preventDefault()
    const v = new FormData(e.target)
    const text = msg.trim()
    run(() => updateGym(info.id, { reminder_message: !text || text === DEFAULT_TEMPLATE ? null : text, email_reminders: v.get('email_reminders') === 'on', whatsapp_reminders: v.get('whatsapp_reminders') === 'on' }), 'Recordatorios guardados')
  }
  const sendTest = () => run(async () => {
    const r = await notifyApi({ action: 'test', channel: test.channel, to: test.to })
    if (!r.ok) throw new Error(r.error || 'No se pudo enviar.')
  }, 'Mensaje de prueba enviado')
  const saveMode = () => run(() => updateGym(info.id, { biometric_mode: mode }), 'Acceso biométrico guardado')
  const newKey = () => window.confirm('La clave anterior dejará de funcionar. ¿Continuar?') && run(async () => setKey(await rotateDeviceKey()), 'Clave generada')
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast('Copiado') } catch { toast('No se pudo copiar', 'bad') } }
  const saved = info.biometric_mode

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <form className="card h-fit p-6" onSubmit={save}>
        <h3 className="mb-1 font-semibold">Gimnasio</h3>
        <Field label="Nombre" name="name" required defaultValue={info.name} />
        <Field label="Teléfono" name="phone" defaultValue={info.phone || ''} />
        <Field label="Dirección del local" name="address" defaultValue={info.address || ''} />
        <Field label="Avisar vencimiento con (días)" name="warn_days" type="number" min="1" max="30" required defaultValue={info.warn_days} />
        <button className="btn btn-p mt-5">Guardar</button>
      </form>

      <section className="card p-6">
        <h3 className="mb-3 font-semibold">Acceso biométrico</h3>
        <div className="space-y-2">
          {MODES.map(([k, t, d]) => (
            <label key={k} className={`flex cursor-pointer gap-3 rounded-xl border p-3.5 ${mode === k ? 'border-gx-amb bg-gx-amb/10' : 'border-gx-line'}`}>
              <input type="radio" name="mode" className="mt-1 accent-amber-500" checked={mode === k} onChange={() => setMode(k)} />
              <span><b className="block">{t}</b><span className="text-sm text-gx-mut">{d}</span></span>
            </label>
          ))}
        </div>
        <button className="btn btn-p mt-4" disabled={mode === saved} onClick={saveMode}>Guardar modo</button>
        <p className="mt-2 text-xs text-gx-mut">El QR del carnet funciona siempre, también como respaldo.</p>

        {saved === 'phone' && (
          <div className="mt-5 border-t border-gx-line pt-4 text-center">
            <div className="flex justify-center"><QrImage text={`${base}/acceso`} size={150} alt="Enlace de acceso" /></div>
            <p className="mt-2 text-sm text-gx-mut">Imprime este QR en la entrada: los miembros ya vinculados ingresan desde su celular.</p>
            <button className="btn btn-s mt-2" onClick={() => copy(`${base}/acceso`)}>Copiar enlace</button>
            <p className="mt-3 text-xs text-gx-warn">Ese ingreso no comprueba que la persona esté físicamente en el gimnasio.</p>
          </div>
        )}
        {saved === 'device' && (
          <div className="mt-5 space-y-3 border-t border-gx-line pt-4 text-sm">
            <p className="text-gx-mut">El lector (o su software) debe llamar a esta dirección cada vez que reconozca una huella o rostro:</p>
            <pre className="overflow-x-auto rounded-xl bg-gx-bg p-3 text-xs text-slate-300">{`POST ${base}/api/device-checkin\nx-gym-key: ${key || 'TU_CLAVE'}\n{"device_user_id": 12}`}</pre>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn btn-s" onClick={newKey}>{info.device_key_hash ? 'Regenerar clave' : 'Generar clave'}</button>
              {key && <button className="btn btn-s" onClick={() => copy(key)}>Copiar clave</button>}
            </div>
            {key && <p className="break-all font-mono text-xs text-gx-amb">{key}</p>}
            <p className="text-xs text-gx-mut">{key ? 'Guárdala ahora: no se vuelve a mostrar.' : info.device_key_hash ? 'Ya hay una clave activa (no se puede volver a ver).' : 'Aún no hay clave.'} El ID de cada miembro aparece en su carnet.</p>
          </div>
        )}
      </section>
      <form className="card h-fit p-6 lg:col-span-2" onSubmit={saveReminders}>
        <h3 className="mb-1 font-semibold">Recordatorios de vencimiento</h3>
        <div className="mb-3 flex flex-wrap gap-2 text-xs font-semibold">
          <span className={`rounded-md border px-2.5 py-1 ${ch?.email ? 'border-gx-ok/40 text-gx-ok' : 'border-gx-line text-gx-mut'}`}>Correo: {ch?.email ? `listo (${ch.emailVia})` : 'sin configurar en el servidor'}</span>
          <span className={`rounded-md border px-2.5 py-1 ${ch?.whatsapp ? 'border-gx-ok/40 text-gx-ok' : 'border-gx-line text-gx-mut'}`}>WhatsApp: {ch?.whatsapp ? 'listo' : 'sin configurar en el servidor'}</span>
        </div>
        <p className="text-sm text-gx-mut">Este mensaje se usa en los botones de WhatsApp manual y en los correos. Puedes usar: <span className="font-mono">{TEMPLATE_VARS.join(' ')}</span>.</p>
        <label className="lbl">Mensaje</label>
        <textarea className="inp" rows={3} maxLength={600} value={msg} onChange={(e) => setMsg(e.target.value)} />
        <p className="mt-2 rounded-lg bg-gx-bg p-3 text-sm text-gx-mut"><b className="text-slate-300">Vista previa: </b>{fillTemplate(msg, { name: 'Luis Quispe', gym: info.name, expiry: 'vence el 25/12/2026', link: `${base}/mi#…` })}</p>

        <h4 className="mb-1 mt-5 text-sm font-semibold">Envío automático</h4>
        <label className="flex cursor-pointer gap-2.5 py-1"><input type="checkbox" name="email_reminders" defaultChecked={info.email_reminders} className="mt-1 accent-amber-500" />
          <span><b className="block text-sm">Por correo</b><span className="text-xs text-gx-mut">Cada día a las 8:00 (hora de Lima): 3 días antes, el día que vence y 3 días después.</span></span></label>
        <label className="flex cursor-pointer gap-2.5 py-1"><input type="checkbox" name="whatsapp_reminders" defaultChecked={info.whatsapp_reminders} className="mt-1 accent-amber-500" />
          <span><b className="block text-sm">Por WhatsApp</b><span className="text-xs text-gx-mut">Mismos días. WhatsApp exige una plantilla aprobada por Meta, así que este canal no usa el mensaje de arriba.</span></span></label>
        <p className="mt-1 text-xs text-gx-mut">Solo se envía a miembros que autorizaron los avisos y tienen correo o teléfono. Pueden darse de baja desde su portal o respondiendo BAJA.</p>
        <details className="mt-3 rounded-xl border border-gx-line p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Plantilla que debes registrar en Meta (WhatsApp)</summary>
          <p className="mt-2 text-xs text-gx-mut">Categoría: Utilidad · Idioma: Español · Nombre: <span className="font-mono">recordatorio_membresia</span></p>
          <p className="mt-2 rounded-lg bg-gx-bg p-3 font-mono text-xs text-slate-300">{WHATSAPP_TEMPLATE_BODY}<br /><span className="text-gx-mut">Pie: {WHATSAPP_TEMPLATE_FOOTER}</span></p>
          <p className="mt-2 text-xs text-gx-mut">Pasos completos en docs/CANALES.md.</p>
        </details>
        <button className="btn btn-p mt-5">Guardar recordatorios</button>

        <div className="mt-5 flex flex-wrap items-end gap-2 border-t border-gx-line pt-4">
          <div><label className="lbl !mt-0">Enviar prueba por</label><select className="inp" value={test.channel} onChange={(e) => setTest({ ...test, channel: e.target.value })}><option value="email">Correo</option><option value="whatsapp">WhatsApp</option></select></div>
          <div className="min-w-[200px] flex-1"><label className="lbl !mt-0">{test.channel === 'email' ? 'Correo de destino' : 'Teléfono de destino'}</label><input className="inp" value={test.to} onChange={(e) => setTest({ ...test, to: e.target.value })} placeholder={test.channel === 'email' ? 'tu@correo.com' : '987654321'} /></div>
          <button type="button" className="btn" disabled={!test.to.trim() || !ch?.[test.channel]} onClick={sendTest}>Enviar prueba</button>
        </div>
      </form>
    </div>
  )
}
