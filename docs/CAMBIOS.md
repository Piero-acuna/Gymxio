# Cambios de esta versión (respecto al zip anterior)

## Qué se hizo
**Envío automático por correo y por WhatsApp.** Gymxio ahora puede mandar los avisos de vencimiento sin que nadie pulse nada:
- **Correo** por SMTP (tu hosting, Zoho, Gmail…) o por Resend.
- **WhatsApp** con la API oficial de Meta y una plantilla aprobada.
- Con **consentimiento** del miembro, **baja** fácil (desde su portal o respondiendo BAJA) y sin repetir avisos.

## Migración: ya está aplicada
La migración de esta versión ya existe en tu Supabase con el nombre `notifications` (versión `20261124145236`, aplicada el 24 de noviembre). Es equivalente a la que yo había escrito, así que no se volvió a ejecutar: el archivo del proyecto se renombró con esa misma versión para que `supabase db push` no la repita. Se comprobó en la base, con datos de prueba revertidos: el consentimiento se guarda, el aviso de correo y el de WhatsApp pueden coexistir pero no repetirse por canal, las bajas por teléfono funcionan, y un empleado sin permiso no puede cambiar el consentimiento ni los canales.

## Agregados (8)
- `api/_channels.js`: envío de correo (SMTP o Resend) y de WhatsApp (API de Meta).
- `api/notify.js`: estado de los canales, «Enviar aviso» a un miembro y mensaje de prueba.
- `api/whatsapp-webhook.js`: verificación del webhook y bajas al responder BAJA, con firma verificada.
- `docs/CANALES.md`: guía paso a paso (correo, WhatsApp, webhook, tarea diaria, variables).
- `supabase/migrations/20261124145236_notifications.sql` (ya aplicada)
- `tests/channels.test.js`, `tests/notify.test.js`, `tests/webhook.test.js`

## Modificados (18)
- `api/cron-reminders.js`: ahora envía por correo y WhatsApp, solo con consentimiento y sin repetir por canal.
- `api/_lib.js`, `api/_reminder.js`: el correo pasa por el módulo de canales; plantilla de WhatsApp y detección de BAJA.
- `api/portal.js`: el miembro acepta o deja de recibir avisos.
- `src/pages/Miembros.jsx`: casilla de consentimiento y botón «Enviar aviso».
- `src/pages/panel/Configuracion.jsx`: estado de los canales, activación de WhatsApp, plantilla para Meta y envío de prueba.
- `src/pages/public/Portal.jsx`: casilla «Recibir avisos de vencimiento».
- `src/lib/api.js`, `vite.config.js`, `package.json`, `package-lock.json` (nodemailer y smtp-server), `.env.example`.
- `tests/reminders.test.js`, `tests/portal.test.js`, `tests/files.test.js`
- `README.md`, `docs/ROADMAP.md`, `docs/CAMBIOS.md`.

## Eliminados
Ninguno.

## Base de datos (ya aplicada)
- `members.notify_consent`, `notify_consent_at` y `phone_key` (teléfono normalizado para las bajas).
- `gyms.whatsapp_reminders`.
- `reminders_log.channel`, con una restricción única por miembro, aviso, fecha y canal.
