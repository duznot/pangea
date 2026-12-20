// Configuración de autenticación docente (PBKDF2-SHA256).
// Nunca guardes la contraseña en texto plano aquí.
// Para usar otra contraseña en despliegue, define las variables de entorno:
//   VITE_PANGEA_AUTH_SALT
//   VITE_PANGEA_AUTH_HASH
//   VITE_PANGEA_AUTH_ITERATIONS
// Puedes generar nuevos valores desde el panel docente ("Cambiar contraseña").

const env = import.meta.env ?? {}

export const AUTH_CONFIG = {
  salt: env.VITE_PANGEA_AUTH_SALT || 'UrekJQxGB3ick72zcHgp4A==',
  hash: env.VITE_PANGEA_AUTH_HASH || '9yQL+Xfkia+LXC3IDfwOg32xoZylon0JJjQEVcEAyhk=',
  iterations: Number(env.VITE_PANGEA_AUTH_ITERATIONS) || 150000,
  maxAttempts: 5,
  sessionTtlMs: 30 * 60 * 1000, // 30 minutos de sesión activa
}
