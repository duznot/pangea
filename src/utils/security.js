const encoder = new TextEncoder()

export const MAX_IMAGE_RAW_BYTES = 8 * 1024 * 1024 // 8 MB antes de comprimir
export const MAX_IMAGE_WIDTH = 1200
export const MAX_IMAGE_HEIGHT = 1200
export const MAX_IMAGE_DATA_URL_CHARS = 700_000 // ~500 KB base64 aprox.
export const MAX_IMAGES_PER_POST = 5
export const MAX_TITLE_LENGTH = 120
export const MAX_CONTENT_LENGTH = 4000
export const MAX_CAPTION_LENGTH = 160

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp'])
const LOCKOUT_KEY = 'pangea_auth_lock'

function bytesToBase64(bytes) {
  let binary = ''
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  for (let i = 0; i < arr.length; i += 1) {
    binary += String.fromCharCode(arr[i])
  }
  return btoa(binary)
}

function base64ToBytes(b64) {
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

// Comparación en tiempo constante para evitar fugas por temporización.
export function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const len = Math.max(a.length, b.length)
  let diff = a.length ^ b.length
  for (let i = 0; i < len; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  }
  return diff === 0
}

export async function derivePasswordHash(password, saltBase64, iterations = 150000) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Tu navegador no soporta Web Crypto API para verificar la contraseña de forma segura.')
  }
  const saltBytes = base64ToBytes(saltBase64)
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    keyMaterial,
    256
  )
  return bytesToBase64(new Uint8Array(bits))
}

export async function verifyTeacherPassword(password, config) {
  if (typeof password !== 'string' || password.length === 0 || password.length > 256) {
    return false
  }
  const derived = await derivePasswordHash(password, config.salt, config.iterations)
  return timingSafeEqual(derived, config.hash)
}

export async function createPasswordHashEntry(password, iterations = 150000) {
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const saltBase64 = bytesToBase64(salt)
  const hashBase64 = await derivePasswordHash(password, saltBase64, iterations)
  return { salt: saltBase64, hash: hashBase64, iterations }
}

export function evaluatePasswordStrength(password) {
  const checks = {
    length: password.length >= 12,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  }
  const score = Object.values(checks).filter(Boolean).length
  const label =
    score <= 2 ? 'Débil' : score === 3 ? 'Media' : score === 4 ? 'Fuerte' : 'Muy fuerte'
  return { checks, score, label }
}

// Control de intentos fallidos contra fuerza bruta (bloqueo progresivo).
export function getLockoutState() {
  try {
    const raw = localStorage.getItem(LOCKOUT_KEY)
    if (!raw) return { fails: 0, until: 0, round: 0 }
    const data = JSON.parse(raw)
    return {
      fails: Number(data.fails) || 0,
      until: Number(data.until) || 0,
      round: Number(data.round) || 0,
    }
  } catch {
    return { fails: 0, until: 0, round: 0 }
  }
}

export function registerFailedAttempt(maxAttempts = 5) {
  const state = getLockoutState()
  const now = Date.now()
  const fails = state.fails + 1
  if (fails >= maxAttempts) {
    const round = state.round + 1
    const durations = [30_000, 120_000, 300_000] // 30 s, 2 min, 5 min
    const duration = durations[Math.min(round - 1, durations.length - 1)]
    const next = { fails: 0, until: now + duration, round }
    try {
      localStorage.setItem(LOCKOUT_KEY, JSON.stringify(next))
    } catch {
      // Sin almacenamiento disponible
    }
    return next
  }
  const next = { fails, until: 0, round: state.round }
  try {
    localStorage.setItem(LOCKOUT_KEY, JSON.stringify(next))
  } catch {
    // Sin almacenamiento disponible
  }
  return next
}

export function clearLockoutState() {
  try {
    localStorage.removeItem(LOCKOUT_KEY)
  } catch {
    // Sin almacenamiento disponible
  }
}

export function formatRemainingSeconds(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`
}

function stripControlChars(str) {
  let out = ''
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i)
    if (code === 10 || (code >= 32 && code !== 127)) {
      out += str[i]
    }
  }
  return out
}

// Sanitización segura de texto plano (React ya escapa HTML; además quitamos chars de control).
export function sanitizeText(value, maxLength = MAX_CONTENT_LENGTH) {
  if (typeof value !== 'string') return ''
  return stripControlChars(value.replace(/\r\n/g, '\n'))
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLength)
}

export function sanitizeTitle(value) {
  return sanitizeText(value, MAX_TITLE_LENGTH).replace(/\n+/g, ' ')
}

// Permite solo URLs https:// seguras o data URLs raster re-codificadas (nunca SVG ni javascript:).
export function sanitizeImageUrl(url) {
  if (typeof url !== 'string') return ''
  const trimmed = url.trim()
  if (!trimmed) return ''
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed.length <= MAX_IMAGE_DATA_URL_CHARS * 1.5 ? trimmed : ''
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:') return ''
    return parsed.href
  } catch {
    return ''
  }
}

// Verifica los magic bytes reales del archivo para evitar archivos disfrazados.
async function hasValidImageSignature(file) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  // JPEG: FF D8 FF
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) return true
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a
  ) {
    return true
  }
  // WebP: RIFF....WEBP
  if (
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50
  ) {
    return true
  }
  return false
}

// Valida, redimensiona y re-codifica una imagen en canvas (elimina metadatos EXIF y posibles scripts embebidos).
export async function processImageFile(file) {
  if (!file) throw new Error('No se seleccionó ningún archivo.')
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    throw new Error('Formato no permitido. Usa únicamente imágenes JPG, PNG o WebP (no SVG).')
  }
  if (file.size > MAX_IMAGE_RAW_BYTES) {
    throw new Error('La imagen supera el límite de 8 MB. Elige una más liviana.')
  }
  const validSig = await hasValidImageSignature(file)
  if (!validSig) {
    throw new Error('El contenido del archivo no corresponde a una imagen JPG, PNG o WebP válida.')
  }

  const bitmap = await new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('No se pudo leer la imagen seleccionada.'))
    }
    img.src = objectUrl
  })

  const scale = Math.min(1, MAX_IMAGE_WIDTH / bitmap.width, MAX_IMAGE_HEIGHT / bitmap.height)
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  // Mantener transparencia si es PNG/WebP; solo rellenar fondo si se convierte a JPEG.
  if (file.type === 'image/jpeg') {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
  }
  ctx.drawImage(bitmap, 0, 0, width, height)

  let quality = 0.84
  let dataUrl = canvas.toDataURL('image/webp', quality)
  // Fallback si el navegador no codifica webp correctamente
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality)
  }
  while (dataUrl.length > MAX_IMAGE_DATA_URL_CHARS && quality > 0.45) {
    quality -= 0.1
    dataUrl = dataUrl.startsWith('data:image/webp')
      ? canvas.toDataURL('image/webp', quality)
      : canvas.toDataURL('image/jpeg', quality)
  }
  if (dataUrl.length > MAX_IMAGE_DATA_URL_CHARS) {
    throw new Error('Incluso comprimida, la imagen es demasiado grande para guardarse localmente.')
  }
  return dataUrl
}

export function generateId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
