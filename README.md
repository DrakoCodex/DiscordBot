# DrakoStore Bot v3.6.1

Bot diseñado para dejar el código público en GitHub y configurar todo desde **Render (Environment)**.

## Novedades de la v3.5
- **Roles con colores y jerarquía automática:** `👑 Owner` rojo (Administrador y auto-asignado al dueño), `🛡️ Staff` morado, `🎥 Creator` naranja (debajo de Staff), `🤝 Partner`, `🤖 Bots` azul (auto-asignado a bots), `💎 Clientes` celeste y `Miembro` negro (`hoist: false`). La sincronización quita `Miembro` de Owner y Staff y no se los vuelve a asignar.
- **Programa Creator y proyectos en `🤝 PARTNERS`:** `🎥｜creators` muestra el panel bilingüe con el banner oficial y el botón para postularse; `💼｜your-brand` muestra el panel de proyectos con su banner y formulario de solicitud. Las solicitudes llegan a `📨｜solicitudes-creator` y `📨｜solicitudes-partners`, visibles solo para Owner y Staff. Aprobar una postulación Creator asigna `🎥 Creator`; rechazar notifica al solicitante. El rol se crea/reordena al iniciar el bot o ejecutar `/update`.
- **Área privada `🔒 OWNER · STAFF`:** solo Owner, Staff y el bot pueden verla. Staff puede gestionar los canales de esa categoría y utilizar `🤖｜bot-commands`; ahí puede ejecutar `/genkey`, `/genkeycliente`, `/update` y `/setstatus`. `/setloader`, `/setup`, revocación, ampliación y reseteo de keys siguen reservados al Owner.
- **Chat privado de clientes:** la categoría `💎 CLIENTES` y `💬｜chat-clientes` son visibles para los roles `💎 Clientes`, Owner, Staff y el bot. Al emitir una key a un cliente, se asigna `💎 Clientes` para que acceda a ese chat.
- **Panel de estado dinámico:** el canal `📊｜status` y cada canal de juego muestran el estado guardado en Supabase; Online usa verde, mantenimiento naranja y desactualizado rojo. El emoji del canal y el acento del panel coinciden con el estado. Compra y prueba se desactivan mientras un juego no esté online.
- **Sin hilos nuevos:** el bot aplica denegaciones de creación de hilos en las categorías y canales sincronizados. Discord siempre permite eludirlo a miembros con `Administrator`.
- **`/setup` y `/update` idempotentes:** comprueban categorías, roles y canales existentes; sincronizan los paneles y eliminan clones de juegos solo dentro de `🛒 TIENDA · SHOP`, y se ejecutan también al arrancar el bot.
- **Canales de Tienda profesionales:** Cada juego tiene espacio para **Banner/GIF superior**, descripción, estado con hora dinámica, lista de funciones, bloque de precios (`$1.50`, `$6`, `$12`, `$25`), **captura del menú abajo** y 4 botones interactivos (`Comprar`, `Prueba gratis`, `Funciones`, `Pagos`).
- **Tipos de productos:** Free Fire, Counter-Strike 2 y Roblox se muestran como External; ROB RUN y Minecraft Java siguen como Kernel, incluyendo opciones de `/genkey` y los grupos del panel.
- **Avisos de estado bilingües:** cuando `/setstatus` cambia un juego a mantenimiento, desactualizado o disponible, publica el aviso en español e inglés en `🚀｜updates`, con la firma **DrakoStore • by Drako**. El cambio a mantenimiento conserva además el aviso único con `@everyone` en `📢｜announcements`; editar solo la nota no vuelve a notificar.
- **Guía VIP (`📖｜guide`):** Formato completo para clientes en Windows (External y Kernel) con banner superior y botón directo de Ticket de Soporte.
- **Canal de voz 24/7 (`🟢 Soporte en línea`):** Bloqueado para usuarios, el bot se mantiene conectado permanentemente.
- **Sistema de 1 Día Gratis:** Detecta la captura en el ticket, la envía a `#staff-aprobaciones` y al aprobar manda la key por DM.

## Estados de los juegos

Owner o Staff pueden actualizar el estado desde `🤖｜bot-commands`, dentro de `🔒 OWNER · STAFF`, usando `/setstatus juego:<juego> estado:<estado> nota:<opcional>`. El estado puede ser `online`, `maintenance` o `outdated`; la nota opcional admite hasta 200 caracteres. El cambio se guarda en Supabase; el bot confirma el guardado antes de actualizar únicamente el canal del producto seleccionado y `📊｜status`. Al entrar en mantenimiento, se publica además un aviso con `@everyone` en Anuncios; actualizar una nota sin cambiar de estado no vuelve a notificar. El estado permanece al reiniciar Render.

La migración `migrations/20261124030000_game_statuses.sql` crea `game_statuses` con clave por servidor y juego, validación de valores y RLS habilitado. Solo el rol `service_role` tiene acceso a la tabla.

## Enlaces de descarga por juego

Solo el Owner puede ejecutar `/setloader` desde la categoría privada `🔒 OWNER · STAFF`. Selecciona uno de los cinco juegos e indica una URL HTTPS para guardar el enlace, o escribe `off` para desactivar las descargas de ese juego. La configuración se guarda por servidor en `game_loaders`; si no existe un override, se mantienen los enlaces predeterminados. `/genkey` y la aprobación de pruebas gratuitas incluyen un botón de descarga cuando el enlace está activo.

La migración `migrations/20261128030000_game_loaders.sql` crea `game_loaders`, activa RLS y limita el acceso de la tabla al rol `service_role`.

## Imágenes y assets
Los banners de bienvenida, guía, compra, reglas, Creator (`assets/creator-banner.jpg`) y Partners (`assets/partners-banner.jpg`) están incluidos en `assets/` y se sirven desde `/assets/` en Render. En los paneles V2 las imágenes se muestran arriba del mensaje. También se conservan en esa carpeta los archivos y capturas de referencia del ZIP anterior. Render proporciona la base pública automáticamente; se puede sobrescribir con `PUBLIC_ASSET_BASE_URL`. Las imágenes de productos siguen configurándose con URLs de `.env.example`.

## Pruebas gratis y Supabase

El límite de **una prueba aprobada por usuario y servidor** se guarda en Supabase; no depende de la memoria del proceso de Render. La migración `migrations/20261123030500_trial_claims.sql` crea la tabla `trial_claims`, activa RLS y añade índices únicos para impedir duplicados incluso si dos administradores aprueban al mismo tiempo.

La aprobación usa la función SQL `approve_trial`, que crea la licencia y marca la solicitud como aprobada dentro de una operación atómica. Si el bot se reinicia, las solicitudes pendientes y las pruebas aprobadas permanecen registradas. El bot busca licencias vencidas al arrancar y luego cada hora; al vencer `expires_at`, elimina la licencia de Supabase y conserva el historial de prueba, desvinculando su `license_id` opcional.

Owner o Staff también pueden usar `/generarprueba` dentro de un ticket para emitir la prueba al usuario que lo abrió; los tickets existentes se identifican por sus permisos de miembro y los nuevos guardan al autor en el topic. En tickets de prueba el juego se infiere; en compra/soporte se indica `juego:<juego>` cuando no hay juego guardado. El comando conserva la validación de antigüedad mínima de 30 días y el límite atómico de una prueba por usuario y servidor. Envía la key por DM o la deja en el ticket si los DMs están cerrados; si ya estaba aprobada, reenvía la misma key en vez de crear otra.

Para desplegar una copia nueva:

1. Crea la tabla `licenses` con las columnas que usa el bot (`id`, `key`, `game`, `duration_days`, `status`, `discord_user_id`, `hwid`, `activated_at`, `expires_at` y `created_at`).
2. Ejecuta las migraciones de `migrations/` en el proyecto Supabase (incluye `trial_claims`, `game_statuses` y `game_loaders`).
3. Configura `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` únicamente en Render. Nunca publiques la clave `service_role` en GitHub, el navegador o el loader.
4. Configura las URLs de los loaders y las imágenes indicadas en `.env.example`.

Una solicitud rechazada puede volver a intentarse. Una solicitud cancelada también puede volver a crearse. Una solicitud aprobada queda bloqueada permanentemente para ese usuario dentro de ese servidor.

## Permisos de Owner y Staff y gestión de licencias

Las acciones sensibles requieren el rol exacto `👑 Owner` o ser el dueño del servidor. Tener permisos de Administrador no es suficiente. Esta protección se valida dentro del código antes de ejecutar la operación.

Solo Owner puede:

- Ejecutar `/setloader juego:<juego> enlace:<URL HTTPS|off>` para cambiar o desactivar el enlace de descarga de un juego en este servidor.
- Ejecutar `/resethwid`.
- Ejecutar `/revoke key:<key>` para bloquear una licencia.
- Ejecutar `/adddays key:<key> dias:<cantidad>` para ampliar una licencia entre 1 y 3650 días.

Owner y Staff pueden ejecutar `/genkey` y `/genkeycliente` desde la categoría privada. `/genkeyticket` se ejecuta dentro del ticket del cliente y usa automáticamente a quien lo abrió. Ambos comandos nuevos asignan `💎 Clientes` y entregan la licencia por DM; si el DM falla, `/genkeyticket` la deja en el ticket y `/genkeycliente` muestra la key solo en la respuesta privada a Staff. La categoría `💎 CLIENTES` concede acceso a `💬｜chat-clientes` al rol cliente, además de Owner, Staff y el bot. Owner y Staff pueden ejecutar `/update` desde la categoría privada; solo Owner puede ejecutar `/setup` y `/setloader`. Staff no recibe permisos globales de Administrador.

Owner y Staff pueden usar `/ban usuario:<miembro> motivo:<opcional>` dentro de `🔒 OWNER · STAFF`. El comando solo acepta llamadas del servidor configurado, protege al dueño y al bot, y limita a Staff a banear miembros que no tengan rol Owner o Staff. El bot debe tener permiso de servidor **Ban Members** y su rol debe estar por encima del objetivo; el comando no concede permisos nativos de baneo a Staff.

Owner y Staff pueden usar `/darrol usuario:<miembro> rol:<rol>` y `/quitarrol usuario:<miembro> rol:<rol>` desde `🔒 OWNER · STAFF`. Ambos comandos exigen que el bot tenga **Manage Roles** y que el rol del bot esté por encima del rol seleccionado. Por seguridad, no permiten modificar Owner, Staff, Administrator ni a miembros con esos privilegios; tampoco modifican al dueño del servidor ni roles administrados por integraciones.

Owner y Staff pueden aprobar o rechazar pruebas gratuitas, ejecutar `/generarprueba` dentro de un ticket y cerrar tickets. `/revoke` cambia el estado de la licencia a `banned`. `/adddays` aumenta `duration_days` y, si la licencia ya estaba activada, también extiende `expires_at`. Una licencia revocada no se puede ampliar con ese comando.
