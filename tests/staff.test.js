import { describe, it, expect } from 'vitest'
import { run } from '../api/staff.js'
import { PERMISSIONS, PRESETS, cleanPermissions } from '../api/_permissions.js'
import { fakeDb } from './helpers/fakeDb.js'

const auth = { authorization: 'Bearer tok' }
const req = (body, headers = auth) => ({ method: 'POST', headers, body })
const sembrar = (role = 'owner') => fakeDb({
  profiles: [{ user_id: 'u1', gym_id: 1, role, permissions: [] }, { user_id: 'e1', gym_id: 1, role: 'trainer', permissions: ['attendance'] }, { user_id: 'x1', gym_id: 2, role: 'trainer', permissions: [] }],
}, { __users: { tok: { id: 'u1' } } })
const nuevo = { action: 'create', email: 'ana@gym.com', password: 'secreto1', full_name: 'Ana', role: 'reception' }

describe('catálogo de permisos', () => {
  it('las plantillas solo usan permisos que existen', () => {
    for (const lista of Object.values(PRESETS)) expect(cleanPermissions(lista)).toEqual(lista)
  })
  it('descarta los inventados y los repetidos', () => {
    expect(cleanPermissions(['attendance', 'hack', 'attendance', 'payments.view'])).toEqual(['attendance', 'payments.view'])
    expect(cleanPermissions('no es lista')).toEqual([])
  })
  it('cada permiso tiene nombre corto y etiqueta', () => {
    for (const p of PERMISSIONS) expect(p.short && p.label).toBeTruthy()
  })
})

describe('api/staff: cuentas de empleados', () => {
  it('crea al empleado con los permisos elegidos y descarta los inválidos', async () => {
    const db = sembrar()
    await run(req({ ...nuevo, role: 'trainer', permissions: ['attendance', 'payments.view', 'hack'] }), db)
    const p = db.tables.profiles.find((x) => x.user_id === 'nuevo-ana@gym.com')
    expect(p).toMatchObject({ gym_id: 1, role: 'trainer', permissions: ['attendance', 'payments.view'] })
  })
  it('sin permisos explícitos usa la plantilla del rol', async () => {
    const db = sembrar()
    await run(req(nuevo), db)
    expect(db.tables.profiles.find((x) => x.user_id === 'nuevo-ana@gym.com').permissions).toEqual(PRESETS.reception)
  })
  it('valida rol y contraseña', async () => {
    await expect(run(req({ ...nuevo, role: 'owner' }), sembrar())).rejects.toMatchObject({ status: 400 })
    await expect(run(req({ ...nuevo, password: '123' }), sembrar())).rejects.toMatchObject({ status: 400 })
  })
  it('solo el dueño administra el equipo', async () => {
    await expect(run(req(nuevo), sembrar('reception'))).rejects.toMatchObject({ status: 403 })
  })
  it('cambia los permisos y, si no se envían, los deja como están', async () => {
    const db = sembrar()
    await run(req({ action: 'update', user_id: 'e1', role: 'trainer', full_name: 'Pedro', permissions: ['attendance', 'classes.manage'] }), db)
    expect(db.tables.profiles.find((x) => x.user_id === 'e1').permissions).toEqual(['attendance', 'classes.manage'])
    await run(req({ action: 'update', user_id: 'e1', role: 'trainer', full_name: 'Pedro' }), db)
    expect(db.tables.profiles.find((x) => x.user_id === 'e1').permissions).toEqual(['attendance', 'classes.manage'])
  })
  it('no toca a uno mismo ni a empleados de otro gimnasio', async () => {
    const db = sembrar()
    await expect(run(req({ action: 'update', user_id: 'u1', role: 'trainer' }), db)).rejects.toMatchObject({ status: 400 })
    await expect(run(req({ action: 'update', user_id: 'x1', role: 'reception' }), db)).rejects.toMatchObject({ status: 400 })
  })
})
