import { useCallback, useEffect, useState } from 'react'
import { postJson } from '../../lib/http'
import { fmtDate } from '../../lib/format'
import { waLink } from '../../../api/_reminder.js'
import QrImage from '../../components/QrImage'

const TONE = { ok: 'border-gx-ok/40 bg-gx-ok/10 text-gx-ok', warn: 'border-gx-warn/40 bg-gx-warn/10 text-gx-warn', bad: 'border-gx-bad/40 bg-gx-bad/10 text-gx-bad' }
const LABEL = { ok: 'Activa', warn: 'Por vencer', bad: 'Vencida' }
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const dayLabel = (s) => `${DIAS[new Date(s + 'T12:00:00Z').getUTCDay()]} ${s.slice(8)}/${s.slice(5, 7)}`

/** /mi#TOKEN: portal del miembro. Su enlace personal es su llave: ve su carnet y reserva clases, sin contraseña. */
export default function Portal() {
  const token = window.location.hash.slice(1)
  const [data, setData] = useState(null)
  const [err, setErr] = useState(token ? '' : 'Falta el enlace. Pide uno en recepción.')
  const [busy, setBusy] = useState(false)

  const call = useCallback(async (body) => {
    setBusy(true); setErr('')
    try { setData(await postJson('/api/portal', { token, ...body })) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }, [token])
  useEffect(() => { if (token) call({ action: 'get' }) }, [token, call])

  const m = data?.member
  const byDay = (data?.slots || []).reduce((acc, s) => { (acc[s.day] ||= []).push(s); return acc }, {})
  const renew = data?.gym.phone ? waLink(data.gym.phone, `Hola, soy ${m?.name}. Quiero renovar mi membresía.`) : null

  return (
    <div className="mx-auto min-h-screen max-w-md px-4 py-6" style={{ background: 'radial-gradient(ellipse at 50% 0,#0b1426 0,#050914 70%)' }}>
      <div className="mb-5 flex items-center gap-3">
        <img src="/favicon.svg" alt="" className="h-10 w-10" />
        <div><h1 className="font-bold leading-tight">{data?.gym.name || <>Gym<span className="text-amber-400">xio</span></>}</h1><p className="text-xs text-gx-mut">Portal del miembro</p></div>
      </div>
      {err && <p role="alert" className="card mb-4 border-gx-bad/40 p-4 text-gx-bad">{err}</p>}
      {!data && !err && <p className="text-gx-mut">Cargando…</p>}

      {data && (
        <div className="space-y-4">
          <section className="card p-5 text-center">
            <h2 className="text-lg font-bold">{m.name}</h2>
            <p className="text-sm text-gx-mut">{m.plan_name}</p>
            <span className={`mt-2 inline-block rounded-md border px-2.5 py-0.5 text-xs font-semibold ${TONE[m.status]}`}>{LABEL[m.status]}</span>
            <p className="mt-2 text-sm">{m.end_date ? <>Vence el <b className="font-mono">{fmtDate(m.end_date)}</b>{m.days_left >= 0 && <span className="text-gx-mut"> · {m.days_left === 0 ? 'hoy' : `en ${m.days_left} ${m.days_left === 1 ? 'día' : 'días'}`}</span>}</> : 'Sin membresía registrada'}</p>
            <div className="mt-4 flex justify-center"><QrImage text={data.qr} size={200} alt="Tu código de acceso" /></div>
            <p className="mt-2 text-xs text-gx-mut">Muestra este código en recepción para ingresar.</p>
            {m.status !== 'ok' && renew && <a href={renew} target="_blank" rel="noreferrer" className="btn btn-p mt-4 inline-block">Renovar por WhatsApp</a>}
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Reservar una clase</h2>
            {Object.keys(byDay).length ? Object.entries(byDay).map(([day, slots]) => (
              <div key={day} className="mb-3 last:mb-0">
                <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-gx-mut">{dayLabel(day)}</h3>
                {slots.map((s) => {
                  const full = s.taken >= s.capacity
                  return (
                    <div key={s.class_id + s.day} className="flex items-center justify-between gap-3 border-t border-gx-line py-2.5 first:border-t-0">
                      <div className="min-w-0"><b className="block">{s.name} <span className="font-mono text-sm font-normal text-gx-mut">{s.at_time}</span></b>
                        <span className="text-xs text-gx-mut">{s.coach} · {s.taken}/{s.capacity} cupos{s.mine ? (s.mine.status === 'espera' ? ' · estás en lista de espera' : ' · ¡reservada!') : ''}</span></div>
                      {s.mine
                        ? <button className="btn btn-s" disabled={busy} onClick={() => call({ action: 'cancel', booking_id: s.mine.id })}>Cancelar</button>
                        : <button className="btn btn-s btn-p whitespace-nowrap" disabled={busy || s.blocked} title={s.blocked ? 'Tu membresía no cubre esta fecha' : ''} onClick={() => call({ action: 'book', class_id: s.class_id, day: s.day })}>{full ? 'Lista de espera' : 'Reservar'}</button>}
                    </div>
                  )
                })}
              </div>
            )) : <p className="text-sm text-gx-mut">No hay clases programadas en los próximos días.</p>}
          </section>

          <section className="card p-5">
            <label className="flex cursor-pointer gap-3">
              <input type="checkbox" className="mt-1 accent-amber-500" checked={!!data.notify} disabled={busy} onChange={(e) => call({ action: 'prefs', enabled: e.target.checked })} />
              <span><b className="block text-sm">Recibir avisos de vencimiento</b><span className="text-xs text-gx-mut">Por WhatsApp y correo. Puedes cambiarlo cuando quieras.</span></span>
            </label>
          </section>

          <section className="card p-5">
            <h2 className="mb-1 font-semibold">Mi asistencia</h2>
            <p className="text-sm text-gx-mut">Viniste <b className="font-mono text-slate-100">{data.attendance.last30}</b> {data.attendance.last30 === 1 ? 'día' : 'días'} en los últimos 30.</p>
            {data.attendance.recent.length > 0 && <p className="mt-1 font-mono text-xs text-gx-mut">{data.attendance.recent.map(fmtDate).join(' · ')}</p>}
          </section>
          {data.gym.address && <p className="text-center text-xs text-gx-mut">{data.gym.address}</p>}
        </div>
      )}
      <p className="mt-6 text-center text-xs text-gx-mut"><a href="/legal#privacidad">Privacidad</a> · <a href="/reclamos">Libro de Reclamaciones</a></p>
    </div>
  )
}
