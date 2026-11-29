import { memberSecrets } from './api'
import { expiryPhrase, fillTemplate, waLink } from '../../api/_reminder.js'
import { todayLima } from './format'

/** Abre WhatsApp con el recordatorio escrito y el enlace personal del miembro. La persona solo pulsa «enviar». */
export async function openReminder({ member, gym }) {
  const w = window.open('', '_blank') // se abre al instante para que el navegador no lo bloquee
  try {
    const s = await memberSecrets(member.id)
    const expiry = member.end_date ? expiryPhrase(member.end_date, todayLima()) : 'no está vigente'
    const text = fillTemplate(gym.reminder_message, { name: member.name, gym: gym.name, expiry, link: `${window.location.origin}/mi#${s.portal_token}` })
    const url = waLink(member.phone, text)
    if (!url) throw new Error('El teléfono de este miembro no sirve para WhatsApp.')
    if (w) w.location.href = url
    else window.location.href = url
  } catch (e) { w?.close(); throw e }
}
