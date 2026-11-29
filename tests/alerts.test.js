import { describe, it, expect } from 'vitest'
import { buildAlerts } from '../src/lib/alerts'
import { can as canDo } from '../src/lib/permissions'

const today = '2026-11-10'
const m = (id, end_date) => ({ id, name: 'Miembro ' + id, end_date })
const members = [m(1, '2026-11-05'), m(2, '2026-11-09'), m(3, '2026-11-10'), m(4, '2026-11-17'), m(5, '2026-12-30')]
const todo = () => true
const nada = () => false

describe('alertas', () => {
  it('separa vencidas y por vencer, y pone primero las más fáciles de recuperar', () => {
    const { groups, count } = buildAlerts({ members, can: todo, today })
    const [vencidas, porVencer] = groups
    expect(vencidas.items.map((i) => i.id)).toEqual(['m2', 'm1'])
    expect(vencidas.items[0].detail).toBe('Venció hace 1 día')
    expect(porVencer.items.map((i) => i.id)).toEqual(['m3', 'm4'])
    expect(porVencer.items[0].detail).toBe('Vence hoy')
    expect(count).toBe(4)
  })
  it('ofrece WhatsApp solo si el miembro tiene teléfono', () => {
    const conTelefono = [{ ...m(1, '2026-11-05'), phone: '987654321' }, m(2, '2026-11-06')]
    const items = buildAlerts({ members: conTelefono, can: todo, today }).groups[0].items
    expect(items.find((i) => i.id === 'm1').secondary).toEqual({ label: 'WhatsApp', action: { type: 'whatsapp', id: 1 } })
    expect(items.find((i) => i.id === 'm2').secondary).toBeNull()
  })
  it('cada alerta de membresía trae la acción de renovar', () => {
    expect(buildAlerts({ members, can: todo, today }).groups[0].items[0].action).toEqual({ type: 'renew', id: 2 })
  })
  it('muestra 5 ítems pero cuenta todos y ofrece ver la lista completa', () => {
    const muchos = Array.from({ length: 8 }, (_, i) => m(i + 1, '2026-11-01'))
    const g = buildAlerts({ members: muchos, can: todo, today }).groups[0]
    expect(g.items).toHaveLength(5)
    expect(g.total).toBe(8)
    expect(g.more).toEqual({ type: 'filter', filter: 'Vencido' })
  })
  it('sin permiso para gestionar miembros no ve alertas de membresías', () => {
    expect(buildAlerts({ members, can: nada, today }).count).toBe(0)
  })
  it('los reclamos vencidos se marcan en rojo y se ordenan por plazo', () => {
    const complaints = [{ id: 1, code: '0001-2026', kind: 'reclamo', consumer_name: 'Ana', due_date: '2026-11-20' }, { id: 2, code: '0002-2026', kind: 'queja', consumer_name: 'Luis', due_date: '2026-11-08' }]
    const r = buildAlerts({ members: [], complaints, can: (p) => p === 'complaints', today })
    expect(r.hasBad).toBe(true)
    expect(r.groups[0].items[0].id).toBe('c2')
    expect(r.groups[0].items[0].detail).toBe('Plazo vencido hace 2 días')
    expect(buildAlerts({ members: [], complaints, can: nada, today }).count).toBe(0)
  })
  it('avisa al dueño de la configuración pendiente', () => {
    const info = { name: 'Iron Fit', ruc: null, biometric_mode: 'device', device_key_hash: null }
    const g = buildAlerts({ members: [], info, can: todo, isOwner: true, today }).groups[0]
    expect(g.items.map((i) => i.id)).toEqual(['fiscal', 'key'])
    expect(buildAlerts({ members: [], info, can: todo, isOwner: false, today }).count).toBe(0)
    expect(buildAlerts({ members: [], info: { ...info, ruc: '20123456789', address: 'Av. 1', biometric_mode: 'phone' }, can: todo, isOwner: true, today }).count).toBe(0)
  })
})

describe('permisos en la interfaz', () => {
  it('el dueño puede todo y los demás solo lo que tienen', () => {
    expect(canDo({ role: 'owner' }, 'members.delete')).toBe(true)
    expect(canDo({ role: 'reception', permissions: ['attendance'] }, 'attendance')).toBe(true)
    expect(canDo({ role: 'reception', permissions: ['attendance'] }, 'payments.view')).toBe(false)
    expect(canDo({ role: 'trainer' }, 'attendance')).toBe(false)
    expect(canDo(null, 'attendance')).toBe(false)
  })
})
