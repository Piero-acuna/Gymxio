export { PERMISSIONS, PRESETS, cleanPermissions } from '../../api/_permissions.js'

/** ¿Esta persona puede hacer esto? El dueño puede todo. */
export const can = (profile, perm) => !!profile && (profile.role === 'owner' || (profile.permissions || []).includes(perm))
