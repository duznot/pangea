# PANGEA web (React + Vite)

Sitio web del grupo de investigación en Geología y Geofísica **PANGEA** (Universidad de Pamplona).

## Comandos

- `npm install` — instalar dependencias
- `npm run dev` — servidor local de desarrollo
- `npm run build` — genera `/dist` listo para publicar
- `npm run preview` — previsualiza el build de producción

## Acceso docente y seguridad

- El acceso docente usa **una sola contraseña** verificada mediante hash **PBKDF2-SHA256** (150 000 iteraciones + *salt*) y comparación en tiempo constante (`src/utils/security.js` + `src/config/auth.js`). **La contraseña no se guarda en texto plano.**
- Incluye **bloqueo progresivo contra fuerza bruta** (tras 5 intentos fallidos) y expiración automática de sesión en `sessionStorage` (30 minutos).
- **Para cambiar la contraseña:** inicia sesión en la sección *Noticias → Acceso docente*, abre **"Cambiar contraseña docente (generar hash)"**, genera el nuevo hash y reemplaza los valores en `src/config/auth.js` o en las variables de entorno:
  - `VITE_PANGEA_AUTH_SALT`
  - `VITE_PANGEA_AUTH_HASH`
  - `VITE_PANGEA_AUTH_ITERATIONS`
- Las noticias permiten **título, categoría, contenido en texto plano seguro (sin HTML inyectable), color aleatorio de la paleta PANGEA e imagen opcional** (validada por firma binaria JPG/PNG/WebP, re-codificada en canvas para eliminar metadatos/scripts y comprimida automáticamente; se bloquean SVG y URLs no `https://`).
- **Nota importante de seguridad:** como esta es una aplicación 100% frontend (sin backend) que guarda noticias en `localStorage`, las noticias son visibles solo en ese navegador y la autenticación cliente protege el flujo normal pero no reemplaza un servidor real. Para publicación compartida entre dispositivos y seguridad de nivel institucional, se recomienda migrar la autenticación y base de datos a un backend (por ejemplo Supabase Auth o Firebase).
