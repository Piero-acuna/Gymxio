// Catálogo de permisos por empleado (lo usan la API y la interfaz). Debe coincidir con el check de profiles.permissions.
export const PERMISSIONS = [
  { id: 'members.manage', short: 'Miembros', label: 'Registrar, editar y renovar miembros', hint: 'Incluye cobrar la membresía, el carnet, la biometría y la foto del rostro.' },
  { id: 'members.delete', short: 'Eliminar', label: 'Eliminar miembros', hint: 'Borra también su foto, su DNI y su asistencia.' },
  { id: 'members.dni', short: 'DNI', label: 'Ver y subir el DNI de los miembros', hint: 'Es un dato personal sensible: dáselo solo a quien lo necesite.' },
  { id: 'attendance', short: 'Asistencia', label: 'Registrar asistencia', hint: 'QR, búsqueda manual y lista del día.' },
  { id: 'payments.view', short: 'Pagos', label: 'Ver pagos e ingresos', hint: '' },
  { id: 'plans.manage', short: 'Planes', label: 'Crear y editar planes', hint: '' },
  { id: 'classes.manage', short: 'Clases', label: 'Crear y editar clases', hint: '' },
  { id: 'complaints', short: 'Reclamos', label: 'Ver y responder reclamos', hint: 'Libro de Reclamaciones.' },
]

/** Plantillas por rol: punto de partida que el dueño puede ajustar. */
export const PRESETS = {
  reception: ['members.manage', 'members.dni', 'attendance', 'payments.view'],
  trainer: ['attendance'],
}

/** Deja solo permisos que existen y sin repetir. */
export const cleanPermissions = (list) => [...new Set((Array.isArray(list) ? list : []).filter((p) => PERMISSIONS.some((x) => x.id === p)))]
