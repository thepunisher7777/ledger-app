# LEDGER by ARX · Beta 1.6.3

Beta 1.6.3 añade cierres excepcionales de ciclos sobre la base publicada Beta 1.6.2 (`f151baf`). Personal conserva `flowfi.public.v27`, sus backups y el uso sin login; su configuración de ciclos puede sincronizarse de forma privada y opcional. Pareja mantiene su espacio y permisos independientes. El estado de publicación y las pruebas de navegador se verifican en Actions y GitHub Pages.

- [Smart Pay: vista previa, configuración de Atajos y validación](docs/SMART_PAY.md)

- [Cierres excepcionales: arquitectura, seguridad, uso y validación](docs/EXCEPTIONAL_CYCLES.md)

- [Aceptación, publicación y comprobación manual](docs/RELEASE_1_6_1.md)
- [Auditoría, métricas y estado de entrega](docs/GROWTH_AUDIT.md)
- [Landing y calculadora](docs/GROWTH_WEB.md)
- [Seguridad y corrección de sesión](docs/SECURITY_GROWTH_AUDIT.md)
- [SEO, contenido de cuatro semanas y Premium](docs/GROWTH_PREMIUM_RESEARCH.md)

Novedades 1.6.1: guía inicial, demo independiente sin persistencia, calculadora local, landing, telemetría de valor con consentimiento, caché de rutas públicas y protección frente a respuestas de sesiones antiguas. Premium sigue siendo un diseño futuro: no hay cobros ni restricciones nuevas.

Implementados módulos nativos, invitaciones seguras, RLS/RPC, gastos y repartos, fondos/aportaciones, compensaciones, presupuestos/objetivos, estadísticas, reglas recurrentes manuales, cola offline con conflictos, exportación/restauración separada y desvinculación.

- [Auditoría y estado real](docs/COUPLE_AUDIT.md)
- [Seguridad, RLS y conflictos](docs/COUPLE_SECURITY.md)
- [Configuración, aceptación y costes](docs/COUPLE_SETUP.md)

Ejecutar `npm ci --ignore-scripts`, `python scripts/smoke_check.py` y `npm test`. No fusionar/desplegar hasta validar también Supabase alojado y Safari/PWA en iPhone.

PWA local-first de finanzas personales.

## Beta 1.5.0
- Selector de idioma en Ajustes.
- Modo Automático según el idioma del dispositivo.
- Español, English, Français, Deutsch, Italiano y Português.
- Fechas y formatos monetarios adaptados al locale seleccionado.
- Las categorías internas y la estructura de los backups NO cambian al traducir la interfaz.
- PostHog EU opt-in, sin datos financieros.
- Receptor seguro de migración FlowFi → Ledger.
- Clave histórica `flowfi.public.v27` preservada por compatibilidad.

App: https://thepunisher7777.github.io/ledger-app/

## Beta 1.5.0
- Hotfix de traducciones mixtas en textos dinámicos y tarjetas de Inicio, Estadísticas, Plan y Ajustes.
- Traducción de etiquetas de sistema dentro de líneas combinadas sin modificar los datos guardados.

## Multidivisa

En Ajustes, crea cuentas EUR o USD y elige la moneda base. En Estadísticas, «Cuentas y divisas» muestra saldos actuales y gráficos por cuenta/divisa. El cambio diario BCE se guarda localmente; puedes desactivar su consulta automática y usar uno manual. Las transferencias entre divisas piden el importe recibido real. El patrimonio y los resúmenes se valoran al último tipo guardado, no al cambio histórico. Los préstamos y objetivos tienen su divisa; las cuotas exigen una cuenta de la misma moneda. Los presupuestos y el ahorro mensual existentes conservan EUR.

El importador XML de Portfolio Performance ofrece una **vista previa sin escritura**. Lee cuentas EUR/USD y movimientos de efectivo; señala valores, referencias y transferencias que necesitan mapeo. No importa posiciones ni rentabilidad de inversiones. Usa JSON para una copia completa de Ledger; CSV exporta movimientos y Excel incluye sus denominaciones.

Sin login obligatorio. La sincronización futura será opcional.

### Acceso Pareja sin correo

Preview 2 permite crear una identidad con usuario y contraseña, guardar un código secreto de recuperación y compartir una invitación por enlace/código. No necesita Brevo ni SMTP. El acceso y la recuperación ya se han probado contra Supabase real con identidades ficticias. Personal no requiere registro ni se sincroniza. El usuario probó la vista previa y autorizó integrarla en la publicación habitual el 2026-10-10. Véase [configuración](docs/COUPLE_SETUP.md).

En la publicación habitual la conexión pública de Pareja está preparada; no hace falta introducir claves. Cada persona crea su propia identidad. Mantener sesión está activado por defecto y puede desactivarse al entrar en dispositivos compartidos. Se recuerda el último espacio seleccionado. Véase [sesión y verificación](docs/COUPLE_SESSION.md).
