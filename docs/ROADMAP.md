# Qué falta (revisión de la app)

## Hecho
Recordatorios de vencimiento (WhatsApp con un clic, y envío automático por correo y por WhatsApp con la API de Meta, con consentimiento y baja), portal del miembro por enlace personal, reservas de clases con cupos y lista de espera, permisos por empleado y alertas interactivas.
Índices y permisos de la base, secretos del carnet ocultos (`member_secrets`), pantalla de error, CI, límite de intentos en las rutas públicas, Libro de Reclamaciones (gimnasio y plataforma), textos legales redactados con base en la normativa peruana, y pruebas automáticas del flujo de huella (autenticador simulado), del QR (incluso con fotogramas de video) y de los reclamos.

## Antes de abrirlo a clientes reales
0. **Configurar y probar los canales** (docs/CANALES.md): correo y WhatsApp con tus credenciales, y la aprobación de la plantilla en Meta.
1. **Revisión legal** de `src/legal/content.js` por un abogado, y decidir los plazos comerciales (tope de responsabilidad, aviso de cambios, devoluciones).
2. **Completar las variables** `PROVIDER_*` en Vercel y probar `/reclamos` y `/legal` con datos reales.
3. **Correo:** configurar Resend (`RESEND_API_KEY`, `MAIL_FROM`) para enviar la copia de la hoja y la respuesta. Sin eso, el dueño debe enviarlas a mano.
4. **Pruebas en dispositivos reales:** cámara, huella o rostro de celulares y lector biométrico (en este entorno no hay cámara ni biometría).
5. **Libro físico de respaldo** y aviso impreso con el QR en cada local.
6. **Activar** la protección contra contraseñas filtradas (Supabase > Authentication).
7. Ver si corresponde **inscribir el banco de datos** y designar responsable ante la Autoridad Nacional de Protección de Datos Personales.

## Análisis: qué más implementar (por prioridad)
Esfuerzo: **S** = días, **M** = 1 a 3 semanas, **L** = más de un mes.

### 1. Lo que más ayuda a vender y a retener
| Qué | Por qué importa | Esfuerzo |
|---|---|---|
| **Portal del miembro**: pagar y renovar desde el portal (ya ve su carnet, su vencimiento y reserva clases) | Falta el pago en línea | M |
| **Cobros en línea** (Yape, Plin, Culqi, Niubiz) y enlace de pago | Menos morosidad y menos trabajo en caja | M |
| **Más avisos**: bienvenida, cumpleaños, «te extrañamos»; un número de WhatsApp propio por gimnasio; estado de entrega | Hoy hay un solo número y una sola plantilla para toda la plataforma | M |
| **Comprobantes electrónicos SUNAT** (boleta y factura) con un proveedor como Nubefact | **Pospuesto a pedido del dueño** | M |

### 2. Para que el dueño controle el negocio
| Qué | Por qué importa | Esfuerzo |
|---|---|---|
| **Reportes y gráficos**: asistencia por hora y día, ingresos por plan, retención, miembros que dejaron de venir; exportar a Excel | Decidir con datos | M |
| **Caja diaria**: apertura y cierre, pagos mixtos, anulaciones con motivo | Cuadrar el dinero | M |
| **Registro de auditoría** (quién hizo qué y cuándo) y 2FA para el dueño | Confianza y seguridad | S |
| **Gastos y utilidad**, metas mensuales | Saber si el gimnasio gana | M |
| **Congelar, transferir, descuentos, cupones, planes de pareja o familia** | Casos diarios de recepción | M |
| **Papelera de miembros** (recuperar un borrado por error) | Hoy borrar es definitivo | S |

### 3. Experiencia fitness
- **Medidas, objetivos y rutinas** por miembro, y asignar un entrenador a cada uno (M).
- **Venta de bebidas y suplementos** con inventario: encaja con Invenxio, que ya maneja inventario (M).
- **Casilleros** y control de aforo en tiempo real (S a M).

### 4. Captación
- **Prospectos y clase de prueba**, formulario de inscripción en línea, pase de invitado y referidos (M).

### 5. Plataforma y calidad
- **Cobrar a los gimnasios** por usar Gymxio: suscripciones, límites por plan, periodo de prueba (L). **Pospuesto a pedido del dueño.**
- **Sucursales** con acceso cruzado y horarios por sede (L).
- **Uso sin conexión** para recepción (service worker) e íconos PNG para iPhone (S).
- **Pruebas de extremo a extremo** (Playwright) en CI, un proyecto de pruebas separado del de producción, monitoreo de errores (Sentry), y una restauración de respaldo probada (M).
- **Co-dueños**: hoy hay un solo dueño por gimnasio (S).

### Orden que recomiendo
1. Pruebas en dispositivos reales y revisión legal (lo pendiente de arriba).
2. **Cobros en línea de membresías** (hay que elegir proveedor: Culqi, Niubiz, Izipay u otro) y pago desde el portal.
3. Reportes, caja y auditoría.
4. Más avisos (bienvenida, cumpleaños) y WhatsApp propio por gimnasio.
5. SUNAT y cobro de suscripciones a los gimnasios (pospuestos), y sucursales.

### Deuda técnica conocida
- `frontend-legacy/` se puede borrar cuando la versión nueva esté validada (usa funciones que ya no existen).
- Hay un solo dueño por gimnasio y no hay papelera ni auditoría.
- Ingreso desde `/acceso`: no comprueba que la persona esté dentro del gimnasio.
- Pantalla para que quien opera Gymxio responda las hojas del libro de la plataforma (hoy se hace en Supabase).
