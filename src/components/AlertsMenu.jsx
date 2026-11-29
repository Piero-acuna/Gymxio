import { useEffect, useRef, useState } from 'react'

const TONE = { bad: 'text-gx-bad', warn: 'text-gx-warn' }

/** Botón de alertas del encabezado: abre una lista y cada ítem lleva a donde se resuelve. */
export default function AlertsMenu({ alerts, onAction }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return
    const out = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', out)
    window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', out); window.removeEventListener('keydown', esc) }
  }, [open])
  const go = (a) => { setOpen(false); onAction(a) }
  const { groups, count, hasBad } = alerts
  const tone = !count ? 'border-gx-line text-gx-mut' : hasBad ? 'border-gx-bad/40 bg-gx-bad/10 text-gx-bad' : 'border-gx-amb/40 bg-gx-amb/10 text-gx-amb'

  return (
    <div className="relative" ref={box}>
      <button type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)} className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${tone}`}>
        {count ? `⚠ ${count} ${count === 1 ? 'alerta' : 'alertas'}` : '✓ Sin alertas'}
      </button>
      {open && (
        <div role="dialog" aria-label="Alertas" className="card absolute right-0 top-full z-30 mt-2 max-h-[70vh] w-[min(400px,92vw)] overflow-y-auto p-2 shadow-2xl">
          {groups.length ? groups.map((g) => (
            <section key={g.id} className="p-2">
              <h3 className={`mb-1 flex items-center justify-between text-xs font-bold uppercase tracking-wide ${TONE[g.level]}`}>{g.title}<span className="font-mono">{g.total}</span></h3>
              {g.items.map((it) => {
                const body = <><span className="block text-sm font-semibold text-slate-100">{it.label}</span><span className="block text-xs text-gx-mut">{it.detail}</span></>
                return (
                  <div key={it.id} className="flex items-center gap-1 rounded-lg hover:bg-gx-card2">
                    {it.action
                      ? <button type="button" onClick={() => go(it.action)} className="min-w-0 flex-1 px-2.5 py-2 text-left">{body}</button>
                      : <div className="min-w-0 flex-1 px-2.5 py-2">{body}</div>}
                    {it.secondary && <button type="button" onClick={() => go(it.secondary.action)} className="btn btn-s mr-1.5 whitespace-nowrap">{it.secondary.label}</button>}
                  </div>
                )
              })}
              {g.more && g.total > g.items.length && <button type="button" onClick={() => go(g.more)} className="mt-1 w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-amber-400 hover:bg-gx-card2">Ver los {g.total} →</button>}
            </section>
          )) : <p className="p-5 text-center text-gx-mut">Todo en orden: no hay alertas.</p>}
        </div>
      )}
    </div>
  )
}
