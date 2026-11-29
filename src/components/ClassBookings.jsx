import { useState } from 'react'
import { bookClass, cancelBooking } from '../lib/api'
import { addDays, todayLima } from '../lib/format'
import { useRun } from '../hooks/useAsync'
import Modal from './ui/Modal'

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const dow = (s) => DIAS[new Date(s + 'T12:00:00Z').getUTCDay()]
const label = (s) => `${dow(s)} ${s.slice(8)}/${s.slice(5, 7)}`

/** Reservas de una clase: quién viene cada día, lista de espera y reservar o cancelar en nombre de un miembro. */
export default function ClassBookings({ cls, gym, canEdit, onClose }) {
  const { bookings, members, reload } = gym
  const run = useRun(reload)
  const today = todayLima()
  const days = [...Array(8)].map((_, i) => addDays(today, i)).filter((d) => cls.days.includes(dow(d)))
  const [day, setDay] = useState(days[0])
  const [pick, setPick] = useState('')
  const name = (id) => members.find((m) => m.id === id)?.name ?? '—'
  const list = bookings.filter((b) => b.class_id === cls.id && b.day === day)
  const confirmed = list.filter((b) => b.status === 'confirmada')
  const waiting = list.filter((b) => b.status === 'espera')
  const available = members.filter((m) => m.end_date && m.end_date >= day && !list.some((b) => b.member_id === m.id))
  const row = (b, extra = '') => (
    <div key={b.id} className="flex items-center justify-between border-t border-gx-line py-2 first:border-t-0">
      <span>{name(b.member_id)}<span className="ml-2 text-xs text-gx-mut">{extra}</span></span>
      {canEdit && <button className="btn btn-s" onClick={() => run(() => cancelBooking(b.id), 'Reserva cancelada')}>Cancelar</button>}
    </div>
  )

  return (
    <Modal title={`${cls.name} · reservas`} onClose={onClose}>
      {!days.length ? <p className="text-gx-mut">Esta clase no tiene fechas en los próximos 7 días.</p> : (
        <>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {days.map((d) => <button key={d} onClick={() => setDay(d)} className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${d === day ? 'border-gx-amb bg-gx-amb text-[#1a1206]' : 'border-gx-line text-gx-mut'}`}>{label(d)}</button>)}
          </div>
          <p className="mb-2 text-sm"><b className="font-mono">{confirmed.length}/{cls.capacity}</b> cupos ocupados{waiting.length > 0 && <span className="text-gx-warn"> · {waiting.length} en espera</span>}</p>
          {confirmed.length ? confirmed.map((b) => row(b)) : <p className="py-2 text-sm text-gx-mut">Nadie ha reservado todavía.</p>}
          {waiting.length > 0 && <><h3 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wide text-gx-warn">Lista de espera</h3>{waiting.map((b, i) => row(b, `#${i + 1}`))}</>}
          {canEdit && (
            <div className="mt-4 flex gap-2 border-t border-gx-line pt-3">
              <select className="inp" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Miembro">
                <option value="">Reservar para…</option>
                {available.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <button className="btn btn-p whitespace-nowrap" disabled={!pick} onClick={() => run(() => bookClass(cls.id, +pick, day), (r) => (r === 'confirmada' ? 'Reserva confirmada' : 'Quedó en la lista de espera'), () => setPick(''))}>Reservar</button>
            </div>
          )}
        </>
      )}
      <div className="mt-4 flex justify-end"><button className="btn" onClick={onClose}>Cerrar</button></div>
    </Modal>
  )
}
