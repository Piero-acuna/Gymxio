import { useState } from 'react'
import { listStaff, staffApi } from '../../lib/api'
import { PERMISSIONS, PRESETS } from '../../lib/permissions'
import { useLoad, useRun } from '../../hooks/useAsync'
import Modal from '../../components/ui/Modal'
import Field from '../../components/ui/Field'

const ROLE = { owner: 'Dueño', reception: 'Recepción', trainer: 'Entrenador' }
const TITLE = { new: 'Nueva cuenta de empleado', ed: 'Editar empleado', pw: 'Nueva contraseña' }
const OK = { new: 'Cuenta creada', ed: 'Cambios guardados', pw: 'Contraseña actualizada' }
const access = (u) => u.role === 'owner' ? 'Acceso total' : (u.permissions || []).map((id) => PERMISSIONS.find((p) => p.id === id)?.short).filter(Boolean).join(' · ') || 'Solo consulta'

/** Equipo de trabajo: el dueño crea las cuentas de sus empleados y decide a qué puede acceder cada uno. */
export default function Equipos() {
  const { data, ready, reload } = useLoad(listStaff)
  const run = useRun(reload)
  const [m, setM] = useState(null)
  const [role, setRole] = useState('reception')
  const [perms, setPerms] = useState([])

  const open = (x) => { setRole(x.u?.role || 'reception'); setPerms(x.u ? x.u.permissions || [] : PRESETS.reception); setM(x) }
  const pickRole = (r) => { setRole(r); setPerms(PRESETS[r]) } // la plantilla rellena los permisos y luego se pueden ajustar
  const toggle = (id) => setPerms((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  const submit = (e) => {
    e.preventDefault()
    const v = Object.fromEntries(new FormData(e.target))
    const body = { new: { action: 'create', ...v, permissions: perms }, ed: { action: 'update', user_id: m.u?.user_id, ...v, permissions: perms }, pw: { action: 'reset-password', user_id: m.u?.user_id, password: v.password } }[m.type]
    run(() => staffApi(body), OK[m.type], () => setM(null))
  }
  const remove = (u) => window.confirm(`¿Eliminar la cuenta de ${u.full_name || u.email}? Ya no podrá entrar.`) && run(() => staffApi({ action: 'remove', user_id: u.user_id }), 'Cuenta eliminada')
  const u = m?.u

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-gx-mut">Cada empleado entra con su correo y contraseña. Tú decides qué puede hacer.</p>
        <button className="btn btn-p whitespace-nowrap" onClick={() => open({ type: 'new' })}>＋ Empleado</button>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px]">
          <thead><tr><th className="th">Nombre</th><th className="th">Correo</th><th className="th">Rol</th><th className="th">Acceso</th><th className="th text-right">Acciones</th></tr></thead>
          <tbody>
            {data.map((x) => (
              <tr key={x.user_id}>
                <td className="td font-semibold">{x.full_name || 'Sin nombre'}<div className="font-mono text-xs font-normal text-gx-mut">{x.phone}</div></td>
                <td className="td">{x.email}</td><td className="td">{ROLE[x.role]}</td><td className="td text-sm text-gx-mut">{access(x)}</td>
                <td className="td space-x-1.5 text-right">
                  {x.role !== 'owner' && <><button className="btn btn-s" onClick={() => open({ type: 'ed', u: x })}>Editar</button><button className="btn btn-s" onClick={() => open({ type: 'pw', u: x })}>Contraseña</button><button className="btn btn-s" onClick={() => remove(x)}>Eliminar</button></>}
                </td>
              </tr>
            ))}
            {ready && !data.length && <tr><td colSpan={5} className="td py-8 text-center text-gx-mut">Sin personal.</td></tr>}
          </tbody>
        </table>
      </div>
      {m && (
        <Modal title={TITLE[m.type]} onClose={() => setM(null)}>
          <form onSubmit={submit}>
            {m.type !== 'pw' && <Field label="Nombre completo" name="full_name" defaultValue={u?.full_name || ''} required />}
            {m.type === 'new' && <Field label="Correo" name="email" type="email" required autoComplete="off" />}
            {m.type !== 'ed' && <Field label={m.type === 'new' ? 'Contraseña inicial' : 'Contraseña nueva'} name="password" type="text" minLength={6} required autoComplete="off" />}
            {m.type !== 'pw' && <Field label="Teléfono" name="phone" defaultValue={u?.phone || ''} />}
            {m.type !== 'pw' && (
              <>
                <label className="lbl">Plantilla de acceso</label>
                <select name="role" className="inp" value={role} onChange={(e) => pickRole(e.target.value)}>
                  <option value="reception">Recepción</option><option value="trainer">Entrenador</option>
                </select>
                <fieldset className="mt-4 rounded-xl border border-gx-line p-3">
                  <legend className="px-1 text-xs font-semibold text-gx-mut">Permisos</legend>
                  {PERMISSIONS.map((p) => (
                    <label key={p.id} className="flex cursor-pointer gap-2.5 py-1.5">
                      <input type="checkbox" checked={perms.includes(p.id)} onChange={() => toggle(p.id)} className="mt-1 accent-amber-500" />
                      <span><b className="block text-sm">{p.label}</b>{p.hint && <span className="text-xs text-gx-mut">{p.hint}</span>}</span>
                    </label>
                  ))}
                  <p className="mt-2 text-xs text-gx-mut">Todo el personal puede ver la lista de miembros, los planes y las clases. Equipos, Facturación y Configuración son solo del dueño.</p>
                </fieldset>
              </>
            )}
            <div className="mt-5 flex justify-end gap-2.5"><button type="button" className="btn" onClick={() => setM(null)}>Cancelar</button><button className="btn btn-p">Guardar</button></div>
          </form>
        </Modal>
      )}
    </>
  )
}
