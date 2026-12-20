# PANGEA web (React + Vite)

Sitio web del grupo de investigación en Geología y Geofísica **PANGEA** (Universidad de Pamplona).

## Comandos

- `npm install` — instalar dependencias
- `npm run dev` — servidor local de desarrollo
- `npm run build` — genera `/dist` listo para publicar
- `npm run preview` — previsualiza el build de producción

## Publicaciones y acceso docente con Supabase

Las noticias se leen desde `public.news` y se actualizan en tiempo real. Crear, editar, borrar y subir imágenes requiere una sesión docente aprobada y se escribe directamente en Supabase; si Supabase no está configurado o la operación falla, la aplicación no guarda una copia local ni muestra un éxito falso.

### Configuración inicial

1. En Supabase → **SQL Editor**, ejecuta en orden [`20261220160000_create_shared_news.sql`](./supabase/migrations/20261220160000_create_shared_news.sql), [`20261220170000_approved_teacher_access.sql`](./supabase/migrations/20261220170000_approved_teacher_access.sql), [`20261220174900_drop_altcha_challenges.sql`](./supabase/migrations/20261220174900_drop_altcha_challenges.sql) y [`20261220180000_teacher_self_signup_password.sql`](./supabase/migrations/20261220180000_teacher_self_signup_password.sql). Las migraciones crean perfiles/roles y las solicitudes de acceso, eliminan la tabla ALTCHA antigua y permiten asociar cada solicitud con su cuenta Auth.
2. En **Authentication → Providers**, habilita Email y, en **Authentication → Settings/Signups**, desactiva los registros públicos. Configura **URL Configuration → Site URL** para el dominio donde se publicará la web. Este flujo no envía invitaciones ni correos de recuperación, así que no requiere SMTP.
3. Después de aplicar las migraciones, ve a **Authentication → Users** y crea manualmente las dos cuentas iniciales con contraseñas nuevas. La migración asigna `duznot` como superusuario y Francisco Gamboa Ortega como docente según los correos iniciales configurados en el SQL. No reutilices contraseñas que se hayan compartido en el chat. **No guardes contraseñas personales como Edge Function Secrets**: esos secretos son credenciales técnicas y no sirven como contraseña de inicio de sesión.
4. Instala y autentica Supabase CLI, enlaza el proyecto y despliega las funciones:

   ```sh
   supabase link --project-ref fwpxeassjcqmjzaspllt
   supabase functions deploy teacher-access-request
   supabase functions deploy manage-teacher-requests
   ```

   Ambas funciones permiten que el gateway reciba la petición CORS `OPTIONS`. `teacher-access-request` es pública y valida Turnstile; `manage-teacher-requests` valida por sí misma el JWT del usuario y exige el rol `superadmin` antes de administrar solicitudes.
5. En el panel del widget Turnstile, permite `pangea-peach.vercel.app`, `localhost` y `127.0.0.1`. En Supabase → **Edge Functions → Secrets**, guarda la clave secreta nueva del widget como `TURNSTILE_SECRET` y configura `TURNSTILE_HOSTNAMES=pangea-peach.vercel.app`. La lista de producción no debe incluir `localhost` ni `127.0.0.1`, por lo que las solicitudes de prueba locales no se aceptarán en la Edge Function de producción. Como la clave anterior se compartió en el chat, rótala en Cloudflare y guarda la nueva directamente en Supabase; nunca la copies a Vercel, al navegador ni al repositorio.
6. En Vercel → **Settings → Environment Variables**, agrega para Production y Preview:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

   El proyecto también acepta `NEXT_PUBLIC_SUPABASE_URL` junto con `SUPABASE_ANON_KEY` o `SUPABASE_PUBLISHABLE_KEY`, para instalaciones que ya usan esos nombres. Solo usa claves públicas (`anon` o `publishable`); nunca pongas una clave `secret` o `service_role` en Vercel para el frontend. Vuelve a desplegar el sitio después de cambiar las variables. Para desarrollo local, copia `.env.example` a `.env.local` y configura los mismos valores públicos.
7. El profesor usa **Acceso docente → Solicitar acceso docente**, escribe nombre, correo y una contraseña propia, confirma la contraseña y completa Turnstile. La cuenta se crea en Supabase Auth como confirmada pero con rol `pending`; la contraseña nunca se guarda en la tabla de solicitudes. El superusuario debe verificar la identidad del profesor por un medio externo antes de aprobar. Al aprobar, el profesor puede iniciar sesión con la contraseña elegida; al rechazar, se elimina la cuenta pendiente. No se envían correos. Si alguien olvida su contraseña, el superusuario debe restablecerla manualmente en **Authentication → Users**.

La tabla de solicitudes no es legible ni modificable desde el navegador. Los usuarios no aprobados tienen rol `pending` y las políticas RLS bloquean sus escrituras incluso si pueden iniciar sesión. Mantén desactivados los registros públicos.

### Diagnóstico de acceso

- Si `teacher-access-request` responde **404**, despliega la función al mismo proyecto de Supabase que usa la web. El código local no activa la función remota por sí solo.
- Si el inicio de sesión responde **400**, confirma que la cuenta ya fue creada en **Authentication → Users** y que se está usando la contraseña correcta. Una cuenta docente solo podrá publicar después de que el superusuario la apruebe.
- Si la función responde **503** indicando que falta configurar el CAPTCHA, configura `TURNSTILE_SECRET` y `TURNSTILE_HOSTNAMES` en los secretos de Edge Functions.
- Si Turnstile rechaza el token, confirma que el dominio está permitido en el widget y que `TURNSTILE_HOSTNAMES` coincide exactamente con el hostname de producción.

Las imágenes se validan, re-codifican y comprimen en el navegador antes de guardarse en Storage. Las URLs externas siguen aceptando solo `https://`. Las publicaciones locales antiguas se pueden importar desde el botón **Importar noticias de este equipo**, después de iniciar sesión con una cuenta aprobada.
