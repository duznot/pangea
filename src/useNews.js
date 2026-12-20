import { useEffect, useState, useCallback } from 'react'
import { AUTH_CONFIG } from './config/auth'
import {
  NEWS_CATEGORIES,
  NEWS_THEMES,
  SEED_NEWS,
  pickRandomThemeId,
} from './data/pangea'
import {
  MAX_CAPTION_LENGTH,
  MAX_CONTENT_LENGTH,
  MAX_IMAGES_PER_POST,
  clearLockoutState,
  generateId,
  getLockoutState,
  isPlainObject,
  registerFailedAttempt,
  sanitizeImageUrl,
  sanitizeText,
  sanitizeTitle,
  verifyTeacherPassword,
} from './utils/security'

const NEWS_KEY = 'pangea_news_v2'
const LEGACY_KEY = 'pangea_news'
const SESSION_KEY = 'pangea_teacher_session'

function normalizeImages(images, legacyImage, legacyAlt) {
  const candidates = Array.isArray(images)
    ? images
    : legacyImage
      ? [{ src: legacyImage, alt: legacyAlt }]
      : []
  return candidates.slice(0, MAX_IMAGES_PER_POST).reduce((valid, image) => {
    const src = sanitizeImageUrl(typeof image === 'string' ? image : image?.src)
    if (src) {
      const position = typeof image === 'object' ? image?.position : null
      const normalizeCoordinate = (value) =>
        Number.isFinite(value) ? Math.round(Math.max(0, Math.min(100, value))) : 50
      valid.push({
        src,
        alt: sanitizeText(typeof image === 'object' ? image?.alt || '' : '', MAX_CAPTION_LENGTH),
        position: {
          x: normalizeCoordinate(position?.x),
          y: normalizeCoordinate(position?.y),
        },
      })
    }
    return valid
  }, [])
}

function normalizeItem(raw, previousTheme) {
  if (!isPlainObject(raw)) return null
  const title = sanitizeTitle(raw.t)
  const content = sanitizeText(raw.x, MAX_CONTENT_LENGTH)
  if (!title || !content) return null
  const validTheme = NEWS_THEMES.some((th) => th.id === raw.theme)
    ? raw.theme
    : pickRandomThemeId(previousTheme)
  const cat = NEWS_CATEGORIES.includes(raw.cat) ? raw.cat : 'Comunicado'
  const images = normalizeImages(raw.images, raw.img, raw.imgAlt)
  return {
    id: typeof raw.id === 'string' || typeof raw.id === 'number' ? String(raw.id) : generateId(),
    d: sanitizeText(raw.d || new Date().toLocaleDateString('es-CO'), 40),
    cat,
    theme: validTheme,
    t: title,
    x: content,
    images,
    img: images[0]?.src || '',
    imgAlt: images[0]?.alt || '',
  }
}

function isLegacyTestPost(item) {
  if (!item) return false
  const t = String(item.t || '').trim().toLowerCase()
  const x = String(item.x || '').trim().toLowerCase()
  return t === 'asdasd' && x === 'asda'
}

function loadInitialNews() {
  try {
    // Limpiar la clave antigua para evitar volver a migrar pruebas del menú anterior.
    localStorage.removeItem(LEGACY_KEY)
    const raw = localStorage.getItem(NEWS_KEY)
    if (!raw) return SEED_NEWS
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return SEED_NEWS
    const out = []
    let prevTheme = ''
    let removedAny = false
    for (const entry of parsed) {
      if (isLegacyTestPost(entry)) {
        removedAny = true
        continue
      }
      const clean = normalizeItem(entry, prevTheme)
      if (clean) {
        out.push(clean)
        prevTheme = clean.theme
      }
    }
    const finalNews = out.length > 0 ? out : SEED_NEWS
    if (removedAny) {
      localStorage.setItem(NEWS_KEY, JSON.stringify(finalNews))
    }
    return finalNews
  } catch {
    return SEED_NEWS
  }
}

function readValidSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) return 0
    const exp = Number(JSON.parse(raw)?.exp) || 0
    if (exp > Date.now()) return exp
    sessionStorage.removeItem(SESSION_KEY)
    return 0
  } catch {
    return 0
  }
}

function persistNews(items) {
  try {
    localStorage.setItem(NEWS_KEY, JSON.stringify(items))
    return ''
  } catch {
    return 'No se pudo guardar en el navegador porque el almacenamiento local está lleno. Elimina noticias antiguas o usa imágenes más pequeñas.'
  }
}

export default function useNews() {
  const [news, setNews] = useState(loadInitialNews)
  const [storageError, setStorageError] = useState('')
  const [sessionExp, setSessionExp] = useState(readValidSession)
  const [lockUntil, setLockUntil] = useState(() => {
    const s = getLockoutState()
    return s.until > Date.now() ? s.until : 0
  })

  const admin = sessionExp > 0

  // Cerrar sesión automáticamente al expirar el tiempo.
  useEffect(() => {
    if (!sessionExp) return
    const ms = Math.max(0, sessionExp - Date.now())
    const timer = setTimeout(() => {
      setSessionExp(0)
      try {
        sessionStorage.removeItem(SESSION_KEY)
      } catch {
        // ignore
      }
    }, ms)
    return () => clearTimeout(timer)
  }, [sessionExp])

  const commitNews = useCallback((updater) => {
    setNews((prev) => {
      const next = updater(prev)
      const err = persistNews(next)
      if (err) setStorageError(err)
      else setStorageError('')
      return next
    })
  }, [])

  const logout = useCallback(() => {
    setSessionExp(0)
    try {
      sessionStorage.removeItem(SESSION_KEY)
    } catch {
      // ignore
    }
  }, [])

  const login = useCallback(async (password) => {
    const currentLock = getLockoutState()
    if (currentLock.until > Date.now()) {
      setLockUntil(currentLock.until)
      return { ok: false, lockedUntil: currentLock.until, remaining: 0 }
    }
    try {
      const ok = await verifyTeacherPassword(password, AUTH_CONFIG)
      if (ok) {
        clearLockoutState()
        setLockUntil(0)
        const exp = Date.now() + AUTH_CONFIG.sessionTtlMs
        setSessionExp(exp)
        try {
          sessionStorage.setItem(SESSION_KEY, JSON.stringify({ exp }))
        } catch {
          // ignore
        }
        return { ok: true }
      }
      const next = registerFailedAttempt(AUTH_CONFIG.maxAttempts)
      if (next.until > Date.now()) {
        setLockUntil(next.until)
        return { ok: false, lockedUntil: next.until, remaining: 0 }
      }
      return {
        ok: false,
        lockedUntil: 0,
        remaining: Math.max(0, AUTH_CONFIG.maxAttempts - next.fails),
      }
    } catch (err) {
      return { ok: false, error: err?.message || 'Error al verificar la contraseña.' }
    }
  }, [])

  const add = useCallback(({ t, x, cat, images, img, imgAlt, theme }) => {
    const cleanTitle = sanitizeTitle(t)
    const cleanContent = sanitizeText(x, MAX_CONTENT_LENGTH)
    if (!cleanTitle || !cleanContent) {
      return { ok: false, error: 'El título y el contenido son obligatorios.' }
    }
    if (Array.isArray(images) && images.length > MAX_IMAGES_PER_POST) {
      return { ok: false, error: `Puedes añadir hasta ${MAX_IMAGES_PER_POST} imágenes por publicación.` }
    }
    const cleanImages = normalizeImages(images, img, imgAlt)
    const cleanCat = NEWS_CATEGORIES.includes(cat) ? cat : 'Comunicado'
    const formattedDate = new Date().toLocaleDateString('es-CO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })

    commitNews((prev) => {
      const chosenTheme = NEWS_THEMES.some((th) => th.id === theme)
        ? theme
        : pickRandomThemeId(prev[0]?.theme)
      const item = {
        id: generateId(),
        d: formattedDate,
        cat: cleanCat,
        theme: chosenTheme,
        t: cleanTitle,
        x: cleanContent,
        images: cleanImages,
        img: cleanImages[0]?.src || '',
        imgAlt: cleanImages[0]?.alt || '',
      }
      return [item, ...prev]
    })
    return { ok: true }
  }, [commitNews])

  const update = useCallback((id, { t, x, cat, images, img, imgAlt, theme }) => {
    const cleanTitle = sanitizeTitle(t)
    const cleanContent = sanitizeText(x, MAX_CONTENT_LENGTH)
    if (!cleanTitle || !cleanContent) {
      return { ok: false, error: 'El título y el contenido son obligatorios.' }
    }
    if (Array.isArray(images) && images.length > MAX_IMAGES_PER_POST) {
      return { ok: false, error: `Puedes añadir hasta ${MAX_IMAGES_PER_POST} imágenes por publicación.` }
    }
    const cleanImages = normalizeImages(images, img, imgAlt)
    const cleanCat = NEWS_CATEGORIES.includes(cat) ? cat : 'Comunicado'

    commitNews((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              t: cleanTitle,
              x: cleanContent,
              cat: cleanCat,
              images: cleanImages,
              img: cleanImages[0]?.src || '',
              imgAlt: cleanImages[0]?.alt || '',
              theme: NEWS_THEMES.some((th) => th.id === theme) ? theme : item.theme,
            }
          : item
      )
    )
    return { ok: true }
  }, [commitNews])

  const del = useCallback((id) => {
    commitNews((prev) => prev.filter((item) => item.id !== id))
  }, [commitNews])

  const recolor = useCallback((id) => {
    commitNews((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, theme: pickRandomThemeId(item.theme) } : item
      )
    )
  }, [commitNews])

  return {
    news,
    admin,
    sessionExp,
    lockUntil,
    storageError,
    login,
    logout,
    add,
    update,
    del,
    recolor,
  }
}
