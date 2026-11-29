import { useMemo, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { openReminder } from '../../lib/reminders'
import { useGymData } from '../../hooks/useGymData'
import { buildAlerts } from '../../lib/alerts'
import { can as canDo } from '../../lib/permissions'
import AlertsMenu from '../AlertsMenu'
import Inicio from '../../pages/Inicio'
import Miembros from '../../pages/Miembros'
import Asistencia from '../../pages/Asistencia'
import Pagos from '../../pages/Pagos'
import Planes from '../../pages/Planes'
import Clases from '../../pages/Clases'
import Panel from '../../pages/panel/Panel'

// [id, nombre, página, ¿la ve esta persona?]
const TABS = [
  ['inicio', 'Inicio', Inicio, (c) => c('members.manage') || c('payments.view')],
  ['miembros', 'Miembros', Miembros, (c) => c('members.manage')],
  ['asistencia', 'Asistencia', Asistencia, (c) => c('attendance')],
  ['pagos', 'Pagos', Pagos, (c) => c('payments.view')],
  ['planes', 'Planes', Planes, (c) => c('members.manage') || c('plans.manage')],
  ['clases', 'Clases', Clases, () => true],
]
const ROLE = { owner: 'Dueño', reception: 'Recepción', trainer: 'Entrenador' }

export default function Shell() {
  const { profile, session, signOut } = useAuth()
  const gym = useGymData()
  const toast = useToast()
  const can = (p) => canDo(profile, p)
  const tabs = TABS.filter((t) => t[3](can))
  const [tab, setTab] = useState(tabs[0][0])
  const [panel, setPanel] = useState(false)
  const [section, setSection] = useState(null)
  const [intent, setIntent] = useState(null)
  const Page = (tabs.find((t) => t[0] === tab) || tabs[0])[2]
  const isOwner = profile.role === 'owner'
  const alerts = useMemo(
    () => buildAlerts({ members: gym.members, complaints: gym.complaints, info: gym.info, can: (p) => canDo(profile, p), isOwner }),
    [gym.members, gym.complaints, gym.info, profile, isOwner],
  )
  const name = (profile.full_name || session.user.email).split('@')[0]

  const act = (a) => {
    if (a.type === 'whatsapp') {
      const m = gym.members.find((x) => x.id === a.id)
      if (m) openReminder({ member: m, gym: gym.info }).catch((e) => toast(e.message, 'bad'))
      return
    }
    if (a.type === 'panel') { setSection(a.section); setPanel(true); return }
    setPanel(false); setTab('miembros'); setIntent(a) // renovar a un miembro o filtrar la lista
  }
  const togglePanel = () => { setSection(null); setPanel(!panel) }

  return (
    <>
      <header className="flex items-center gap-3 border-b border-gx-line bg-gx-bar px-4 py-3 sm:px-6">
        <img src="/favicon.svg" alt="" className="h-9 w-9" />
        <span className="font-bold">{gym.info?.name || 'Gymxio'}</span>
        <span className="rounded-lg border border-gx-amb/40 bg-gx-amb/10 px-2.5 py-1 text-xs font-semibold text-gx-amb">{ROLE[profile.role]}</span>
        <button className={`btn btn-s ${panel ? 'btn-p' : ''}`} onClick={togglePanel}>{panel ? '← Volver' : '▦ Panel'}</button>
        <span className="flex-1" />
        {!gym.loading && (alerts.count > 0 || can('members.manage') || can('complaints') || isOwner) && <AlertsMenu alerts={alerts} onAction={act} />}
        <span className="grid h-8 w-8 place-items-center rounded-full bg-gx-amb font-bold text-[#1a1206]">{name[0].toUpperCase()}</span>
        <span className="hidden text-gx-mut sm:inline">{name}</span>
        <button className="btn btn-s" onClick={signOut}>Salir</button>
      </header>
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        {gym.loading ? <p className="text-gx-mut">Cargando datos…</p> : panel ? <Panel key={section || 'inicio'} gym={gym} me={profile} can={can} initial={section} /> : (
          <>
            <nav className="card mb-6 flex w-max max-w-full gap-1 overflow-x-auto p-2">
              {tabs.map(([id, label]) => (
                <button key={id} onClick={() => setTab(id)} className={`whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold ${tab === id ? 'bg-gx-amb text-[#1a1206] shadow-lg shadow-amber-500/25' : 'text-gx-mut hover:text-slate-100'}`}>{label}</button>
              ))}
            </nav>
            <Page gym={gym} go={setTab} can={can} intent={intent} onIntent={() => setIntent(null)} />
          </>
        )}
      </main>
      <footer className="mx-auto max-w-6xl px-6 pb-8 text-center text-sm text-gx-mut"><a href="/legal#terminos">Términos</a> · <a href="/legal#privacidad">Privacidad</a> · <a href="/legal#cambios">Cambios y devoluciones</a> · <a href="/reclamos" className="font-semibold text-slate-200">Libro de Reclamaciones</a></footer>
    </>
  )
}
