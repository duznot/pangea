# PANGEA web (React + Vite)

Sitio web del grupo de investigación en Geología y Geofísica **PANGEA** (Universidad de Pamplona).

## Comandos

- `npm install` — instalar dependencias
- `npm run dev` — servidor local de desarrollo
- `npm run build` — genera `/dist` listo para publicar
- `npm run preview` — previsualiza el build de producción

## Publicaciones compartidas con Supabase y Vercel

Sin Supabase configurado, la aplicación queda en **modo local**: las noticias se guardan en el navegador y solo se ven en ese dispositivo. La interfaz muestra un aviso cuando está en ese modo.

### Configuración inicial

1. Crea un proyecto en Supabase y abre **SQL Editor**.
2. Ejecuta la migración [`20261220160000_create_shared_news.sql`](./supabase/migrations/20261220160000_create_shared_news.sql) en SQL Editor o aplícala mediante la integración de GitHub. Crea la tabla, el bucket de imágenes, las políticas RLS y las dos publicaciones iniciales.
3. En **Authentication → Providers**, habilita Email y desactiva los registros públicos. En **Authentication → Users**, crea la cuenta docente autorizada.
4. Copia la **Project URL** y la **anon/public key** de **Project Settings → API**. Nunca uses ni publiques la `service_role` key.
5. En Vercel, abre **Project → Settings → Environment Variables** y agrega para Production y Preview:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
6. Vuelve a desplegar el proyecto. Para desarrollo local, copia `.env.example` como `.env.local` y completa los mismos dos valores.
7. En la web desplegada, inicia sesión en **Acceso docente** con el correo y la contraseña de Supabase. Si hay publicaciones antiguas guardadas en este navegador, usa **Importar noticias de este equipo** una vez.

Las noticias se leen públicamente desde Supabase y se actualizan en tiempo real; solo usuarios autenticados pueden crear, editar o eliminar publicaciones y subir imágenes. Mantén los registros de usuario desactivados y crea únicamente las cuentas docentes autorizadas.

Las imágenes subidas se validan, re-codifican y comprimen en el navegador antes de guardarse en Storage. Las URLs externas siguen aceptando solo `https://`.

### Modo local

Si no hay variables de Supabase, el sitio conserva el modo local para desarrollo y muestra un aviso. En este modo el acceso docente anterior usa el hash PBKDF2 configurado en `src/config/auth.js`; no es compartido ni debe usarse como sustituto de la autenticación de Supabase en producción.
