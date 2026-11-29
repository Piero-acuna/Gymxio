import { useEffect, useMemo, useState } from 'react'
import { checkIn, deleteMember, notifyApi, registerMember, renewMember, saveMemberFiles, updateMember } from '../lib/api'
import { fmtDate, status } from '../lib/format'
import { useToast } from '../context/ToastContext'
import Badge from '../components/ui/Badge'
import Modal from '../components/ui/Modal'
import Person from '../components/ui/Person'
import Carnet from '../components/Carnet'
import { openReminder } from '../lib/reminders'
import MemberFiles from '../components/MemberFiles'

const FILTERS = ['Todos', 'Activo', 'Por vencer', 'Vencido']
const METHODS = ['Efectivo', 'Yape', 'Tarjeta']
const Plans = ({ plans, def }) => <select name="plan" className="inp" defaultValue={def}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
const Method = () => <><label className="lbl">Método de pago</label><select name="method" className="inp">{METHODS.map((x) => <option key={x}>{x}</option>)}</select></>

export default function Miembros({ gym, can, intent, onIntent }) {
  const toast = useToast()
  const { members, plans, reload } = gym
  const [q, setQ] = useState('')
  const [f, setF] = useState('Todos')
  const [modal, setModal] = useState(null)
  const [carnet, setCarnet] = useState(null)
  const [files, setFiles] = useState({})
  const [ch, setCh] = useState({ email: false, whatsapp: false }) // canales automáticos listos en el servidor
  useEffect(() => { notifyApi({ action: 'status' }).then((r) => setCh(r.channels)).catch(() => {}) }, [])
  const open = (x) => { setFiles({}); setModal(x) }
  const rows = useMemo(() => members.filter((m) => (f === 'Todos' || status(m).label === f) && (m.name.toLowerCase().includes(q.toLowerCase()) || m.dni.includes(q))), [members, q, f])

  const run = async (fn, msg) => {
    try { const r = await fn(); toast(typeof msg === 'function' ? msg(r) : msg); setModal(null); await reload() } catch (e) { toast(e.message, 'bad') }
  }
  // Viene de las alertas: renovar a alguien o filtrar la lista
  useEffect(() => {
    if (!intent) return
    if (intent.type === 'filter') setF(intent.filter)
    if (intent.type === 'renew') {
      const x = members.find((y) => y.id === intent.id)
      if (x) { setFiles({}); setModal({ type: 'ren', m: x }) }
    }
    onIntent?.()
  }, [intent, members, onIntent])
  const send = async (x) => {
    try {
      const r = await notifyApi({ action: 'send', member_id: x.id })
      toast(Object.entries(r.results).map(([k, v]) => `${k === 'email' ? 'Correo' : 'WhatsApp'}: ${v}`).join(' · '), r.ok ? 'ok' : 'bad')
    } catch (e) { toast(e.message, 'bad') }
  }
  const remind = (x) => openReminder({ member: x, gym: gym.info }).catch((e) => toast(e.message, 'bad'))
  const remove = async (x) => {
    if (!window.confirm(`¿Eliminar a ${x.name}? Se borrarán su foto, su DNI y su asistencia. Sus pagos se conservan en el historial.`)) return
    try { await deleteMember(gym.info.id, x.id); toast('Miembro eliminado') } catch (e) { toast(e.message, 'bad') } finally { await reload() }
  }
  const submit = (e) => {
    e.preventDefault()
    const v = Object.fromEntries(new FormData(e.target)), m = modal.m
    if (modal.type === 'new') {
      run(async () => {
        const id = await registerMember(v)
        if ((v.email || '').trim() || v.notify === 'on') await updateMember(id, { ...v, notify: v.notify === 'on' })
        let warn = ''
        try { await saveMemberFiles(gym.info.id, id, files) } catch (err) { warn = 'La foto no se pudo subir: ' + err.message }
        setCarnet(id)
        return { warn }
      }, (r) => (r.warn ? 'Miembro registrado. ' + r.warn : 'Miembro registrado'))
    }
    if (modal.type === 'ed') run(async () => { await updateMember(m.id, { ...v, notify: v.notify === 'on' }, m); await saveMemberFiles(gym.info.id, m.id, files) }, 'Cambios guardados')
    if (modal.type === 'ren') run(() => renewMember(m.id, v.plan, v.method), (d) => 'Renovado hasta ' + fmtDate(d))
  }
  const m = modal?.m
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2.5">
        <input className="inp min-w-[220px] flex-1" placeholder="Nombre o DNI…" aria-label="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="card flex gap-1 rounded-xl p-1">
          {FILTERS.map((x) => <button key={x} onClick={() => setF(x)} className={`rounded-lg px-3 py-1.5 text-[13px] ${f === x ? 'bg-gx-amb font-semibold text-[#1a1206]' : 'text-gx-mut'}`}>{x}</button>)}
        </div>
        <button className="btn btn-p" onClick={() => open({ type: 'new' })}>＋ Miembro</button>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse">
          <thead><tr><th className="th">Miembro</th><th className="th">Plan</th><th className="th">Vence</th><th className="th">Estado</th><th className="th text-right">Acciones</th></tr></thead>
          <tbody>
            {rows.length ? rows.map((x) => (
              <tr key={x.id}>
                <td className="td"><Person m={x} /></td><td className="td">{x.plan_name}</td><td className="td font-mono">{fmtDate(x.end_date)}</td><td className="td"><Badge member={x} /></td>
                <td className="td space-x-1.5 text-right">
                  {can('attendance') && <button className="btn btn-s" onClick={() => run(() => checkIn(x.id), 'Ingreso registrado: ' + x.name)}>Ingreso</button>}
                  <button className="btn btn-p btn-s" onClick={() => setModal({ type: 'ren', m: x })}>Renovar</button>
                  <button className="btn btn-s" onClick={() => setCarnet(x.id)}>Carnet</button>
                  {x.notify_consent && (ch.email || ch.whatsapp) && (x.email || x.phone) && <button className="btn btn-s" onClick={() => send(x)}>Enviar aviso</button>}
                  {x.phone && <button className="btn btn-s" onClick={() => remind(x)}>WhatsApp</button>}
                  <button className="btn btn-s" onClick={() => open({ type: 'ed', m: x })}>Editar</button>
                  {can('members.delete') && <button className="btn btn-s" onClick={() => remove(x)}>Eliminar</button>}
                </td>
              </tr>
            )) : <tr><td colSpan={5} className="td py-8 text-center text-gx-mut">Sin resultados. Prueba con otro nombre o registra un miembro nuevo.</td></tr>}
          </tbody>
        </table>
      </div>
      {modal && (
        <Modal title={{ new: 'Nuevo miembro', ed: 'Editar miembro', ren: 'Renovar a ' + (m?.name || '') }[modal.type]} onClose={() => setModal(null)}>
          <form onSubmit={submit}>
            {modal.type !== 'ren' && <>
              <label className="lbl">Nombre completo</label><input name="name" required className="inp" defaultValue={m?.name} />
              <label className="lbl">DNI</label><input name="dni" required pattern="\d{8}" title="8 dígitos" inputMode="numeric" className="inp" defaultValue={m?.dni} />
              <label className="lbl">Teléfono</label><input name="phone" className="inp" defaultValue={m?.phone || ''} />
              <label className="lbl">Correo (opcional)</label><input name="email" type="email" className="inp" defaultValue={m?.email || ''} placeholder="Para recordatorios por correo" />
              <label className="mt-3 flex cursor-pointer gap-2 text-sm"><input type="checkbox" name="notify" defaultChecked={m?.notify_consent} className="mt-0.5 accent-amber-500" />
                <span>El miembro autoriza recibir avisos de vencimiento por WhatsApp y correo<span className="block text-xs text-gx-mut">Puede dejar de recibirlos desde su portal o respondiendo BAJA.</span></span></label>
              <MemberFiles member={m} files={files} onChange={setFiles} canDni={can('members.dni')} />
            </>}
            {modal.type === 'ren' && <p className="text-sm text-gx-mut">Vence el <b className="font-mono">{fmtDate(m.end_date)}</b>. Si ya venció, cuenta desde hoy.</p>}
            {modal.type !== 'ed' && <><label className="lbl">Plan</label><Plans plans={plans} def={m?.plan_id} /><Method /></>}
            <div className="mt-5 flex justify-end gap-2.5"><button type="button" className="btn" onClick={() => setModal(null)}>Cancelar</button><button className="btn btn-p">{modal.type === 'ed' ? 'Guardar cambios' : 'Cobrar y guardar'}</button></div>
          </form>
        </Modal>
      )}
      {members.find((x) => x.id === carnet) && <Carnet member={members.find((x) => x.id === carnet)} mode={gym.info?.biometric_mode} gym={gym.info} onClose={() => setCarnet(null)} />}
    </>
  )
}
