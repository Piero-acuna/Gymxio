import { daysBetween, fmtDate, status, todayLima } from './format'

const MAX = 5
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`

/**
 * Arma las alertas que le corresponden a esta persona según sus permisos.
 * Cada ítem trae una acción: renovar a un miembro, filtrar la lista o abrir una sección del panel.
 */
export function buildAlerts({ members = [], complaints = [], info = null, can, isOwner = false, today = todayLima() }) {
  const groups = []

  if (can('members.manage')) {
    const rows = members.map((m) => ({ m, left: m.end_date ? daysBetween(today, m.end_date) : -1 }))
    const item = ({ m, left }) => ({
      id: 'm' + m.id, label: m.name, action: { type: 'renew', id: m.id },
      secondary: m.phone ? { label: 'WhatsApp', action: { type: 'whatsapp', id: m.id } } : null,
      detail: left < 0 ? `Venció hace ${plural(-left, 'día', 'días')}` : left === 0 ? 'Vence hoy' : `Vence en ${plural(left, 'día', 'días')}`,
    })
    const expired = rows.filter((r) => r.left < 0).sort((a, b) => b.left - a.left) // primero los que vencieron hace menos: son los más fáciles de recuperar
    const soon = rows.filter((r) => r.left >= 0 && status(r.m, today).key === 'warn').sort((a, b) => a.left - b.left)
    if (expired.length) groups.push({ id: 'expired', level: 'bad', title: 'Membresías vencidas', total: expired.length, items: expired.slice(0, MAX).map(item), more: { type: 'filter', filter: 'Vencido' } })
    if (soon.length) groups.push({ id: 'soon', level: 'warn', title: 'Por vencer', total: soon.length, items: soon.slice(0, MAX).map(item), more: { type: 'filter', filter: 'Por vencer' } })
  }

  if (can('complaints') && complaints.length) {
    const rows = complaints.map((c) => ({ c, left: daysBetween(today, c.due_date) })).sort((a, b) => a.left - b.left)
    groups.push({
      id: 'claims', level: rows.some((r) => r.left < 0) ? 'bad' : 'warn', title: 'Reclamos por responder', total: rows.length,
      items: rows.slice(0, MAX).map(({ c, left }) => ({
        id: 'c' + c.id, label: `${c.code} · ${c.kind === 'reclamo' ? 'Reclamo' : 'Queja'} de ${c.consumer_name}`, action: { type: 'panel', section: 'reclamos' },
        detail: left < 0 ? `Plazo vencido hace ${plural(-left, 'día', 'días')}` : `Responder antes del ${fmtDate(c.due_date)}`,
      })),
      more: { type: 'panel', section: 'reclamos' },
    })
  }

  if (isOwner && info) {
    const items = []
    if (!((info.legal_name || info.name) && info.ruc && (info.address || info.fiscal_address))) {
      items.push({ id: 'fiscal', label: 'Completa tus datos fiscales', detail: 'Sin razón social, RUC y dirección no se puede usar tu Libro de Reclamaciones.', action: { type: 'panel', section: 'facturacion' } })
    }
    if (info.biometric_mode === 'device' && !info.device_key_hash) {
      items.push({ id: 'key', label: 'Genera la clave de tus lectores', detail: 'Sin ella los equipos biométricos no pueden registrar ingresos.', action: { type: 'panel', section: 'config' } })
    }
    if (items.length) groups.push({ id: 'setup', level: 'warn', title: 'Configuración pendiente', total: items.length, items })
  }

  return { groups, count: groups.reduce((s, g) => s + g.total, 0), hasBad: groups.some((g) => g.level === 'bad') }
}
