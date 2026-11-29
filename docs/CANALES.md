# Correo y WhatsApp automáticos

## Qué hace Gymxio
Cada día a las 8:00 (hora de Lima) envía un aviso **3 días antes** del vencimiento, **el día que vence** y **3 días después**, por correo y/o WhatsApp.
- Solo a miembros que **autorizaron** los avisos (casilla en su ficha o en su portal).
- Solo en los gimnasios que activaron cada canal (Panel > Configuración).
- Cada aviso sale **una sola vez** por canal. Si un envío falla, se reintenta al día siguiente mientras siga dentro de los días del aviso.
- Quien responde **BAJA** por WhatsApp, o desmarca los avisos en su portal, deja de recibirlos. Cada correo trae el enlace para hacerlo.
- Desde Miembros, el botón **Enviar aviso** manda el aviso a un miembro en el momento (también exige su autorización).

Gymxio solo envía lo que el servidor tiene configurado. Todo se define con variables de entorno en Vercel; los secretos nunca llegan al navegador.

## 1. Correo
Elige **una** opción y define también `MAIL_FROM` (por ejemplo `Iron Fit <avisos@tudominio.com>`).

**A. SMTP** (el correo de tu hosting, Zoho, Gmail con contraseña de aplicación…)

| Variable | Ejemplo |
|---|---|
| `SMTP_HOST` | `smtp.zoho.com` |
| `SMTP_PORT` | `587` (con `SMTP_SECURE=false`) o `465` (con `SMTP_SECURE=true`) |
| `SMTP_USER` / `SMTP_PASS` | usuario y contraseña (en Gmail, una contraseña de aplicación) |

**B. Resend:** crea una cuenta, verifica tu dominio y define `RESEND_API_KEY`.

Consejos: usa un correo de tu propio dominio y configura SPF y DKIM para no caer en spam. Los proveedores tienen límites diarios de envío.

## 2. WhatsApp (API oficial de Meta)
WhatsApp no deja enviar mensajes en masa desde una cuenta común: hay que usar la API oficial (WhatsApp Business Cloud API). Los pasos están en el panel de desarrolladores de Meta; revisa su documentación vigente porque los menús cambian.

1. Crea una cuenta de **Meta Business** y verifica tu negocio.
2. Crea una **app** en developers.facebook.com y agrega el producto **WhatsApp**.
3. Registra un **número de teléfono** para la API (uno que no esté en uso en la app normal de WhatsApp). Copia su **Phone number ID** en `WHATSAPP_PHONE_ID`.
4. Crea un **usuario del sistema** en el Business Manager con permiso de mensajería de WhatsApp y genera un **token permanente** → `WHATSAPP_TOKEN` (el token de prueba caduca).
5. Crea y envía a aprobación esta **plantilla** (el texto debe ser idéntico):
   - Nombre: `recordatorio_membresia` → `WHATSAPP_TEMPLATE`
   - Categoría: Utilidad · Idioma: Español → `WHATSAPP_LANG=es`
   - Cuerpo: `Hola {{1}}, te escribimos de {{2}}. Tu membresía {{3}}. Renueva y revisa tu carnet aquí: {{4}}`
   - Pie: `Responde BAJA para no recibir más avisos.`
6. **Webhook** (para las bajas): en la configuración de WhatsApp de tu app, URL de devolución `https://TU-APP/api/whatsapp-webhook`, un **token de verificación** inventado por ti → `WHATSAPP_VERIFY_TOKEN`, y suscríbete al campo `messages`. La **clave secreta de la app** va en `WHATSAPP_APP_SECRET`.
7. En Panel > Configuración, activa WhatsApp y usa **Enviar prueba** con tu propio número.

Reglas de Meta que Gymxio respeta: los mensajes que inicia un negocio fuera de una conversación abierta solo pueden ser **plantillas aprobadas**; hace falta el **permiso previo** de cada persona; y debe existir una forma de **darse de baja**. Meta cobra por conversación o mensaje según la categoría y el país: consulta sus tarifas vigentes.

Limitaciones actuales: hay **un solo número y una sola plantilla para toda la plataforma** (el nombre del gimnasio va dentro del texto), no se leen respuestas que no sean BAJA y no se guarda el estado de entrega.

La versión de la API de Meta es `v26.0` por defecto; puedes cambiarla con `WHATSAPP_API_VERSION`.

## 3. Tarea diaria
`vercel.json` programa `/api/cron-reminders` a las 13:00 UTC (8:00 Lima). Define `CRON_SECRET` en Vercel y Vercel enviará esa clave al llamar. También define `APP_URL` (por ejemplo `https://gymxio.vercel.app`) para los enlaces del portal.

## 4. Variables

| Variable | Para qué |
|---|---|
| `MAIL_FROM` | Remitente de los correos (obligatoria para correo) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Correo por SMTP |
| `RESEND_API_KEY` | Correo por Resend (alternativa) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEMPLATE`, `WHATSAPP_LANG` | Envío por WhatsApp |
| `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | Webhook de bajas |
| `WHATSAPP_API_VERSION` | Versión de la API de Meta (opcional) |
| `CRON_SECRET`, `APP_URL` | Tarea diaria y enlaces del portal |

## 5. Qué está probado
- **Probado:** entrega real de un correo contra un servidor SMTP local, el formato exacto de la solicitud a WhatsApp contra un servidor simulado de Meta, la firma del webhook (también con una firma calculada por OpenSSL), las bajas por teléfono, el consentimiento, los reintentos y que no se repita ningún aviso.
- **No probado:** el envío real con tu proveedor de correo y con Meta (necesita tus credenciales y la aprobación de la plantilla). Haz la prueba desde Panel > Configuración > Enviar prueba.
- **Para verificar en tu primer despliegue:** el webhook lee el cuerpo sin procesar para validar la firma; confirma con la verificación del webhook de Meta que Vercel lo entrega tal cual.
