import { useState } from 'react'
import MisDatos from './MisDatos'
import Equipos from './Equipos'
import Facturacion from './Facturacion'
import Configuracion from './Configuracion'
import Soporte from './Soporte'
import Reclamos from './Reclamos'

// [id, nombre, componente, ¿la ve esta persona?]
const SECTIONS = [
  ['datos', 'Mis datos', MisDatos, () => true],
  ['equipos', 'Equipos', Equipos, (c, me) => me.role === 'owner'],
  ['facturacion', 'Facturación', Facturacion, (c, me) => me.role === 'owner'],
  ['config', 'Configuración', Configuracion, (c, me) => me.role === 'owner'],
  ['reclamos', 'Reclamos', Reclamos, (c) => c('complaints')],
  ['soporte', 'Soporte', Soporte, () => true],
]

export default function Panel({ gym, me, can, initial }) {
  const items = SECTIONS.filter((s) => s[3](can, me))
  const [id, setId] = useState(items.some((s) => s[0] === initial) ? initial : items[0][0])
  const Section = items.find((s) => s[0] === id)[2]
  return (
    <div className="grid gap-5 lg:grid-cols-[200px_1fr]">
      <nav className="card flex h-fit gap-1 overflow-x-auto p-2 lg:flex-col">
        {items.map(([k, label]) => <button key={k} onClick={() => setId(k)} className={`whitespace-nowrap rounded-xl px-4 py-2.5 text-left text-sm font-semibold ${id === k ? 'bg-gx-amb text-[#1a1206]' : 'text-gx-mut hover:text-slate-100'}`}>{label}</button>)}
      </nav>
      <div className="min-w-0"><Section gym={gym} /></div>
    </div>
  )
}
