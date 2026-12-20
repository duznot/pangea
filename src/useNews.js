import { useEffect, useState, useCallback } from 'react'
import { AUTH_CONFIG } from './config/auth'
import { supabase, supabaseConfigured } from './config/supabase'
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
const NEWS_IMAGES_BUCKET = 'news-images'

async function uploadNewsImages(images, postId) {
  return Promise.all(
    images.map(async (image, index) => {
      if (!image.src.startsWith('data:image/')) return image

      const response = await fetch(image.src)
      if (!response.ok) throw new Error('No se pudo preparar una imagen para subirla.')
      const file = await response.blob()
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        throw new Error('Una imagen tiene un formato no permitido.')
      }

      const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.slice('image/'.length)
      const path = `${postId}/${index}-${generateId()}.${extension}`
      const { error } = await supabase.storage
        .from(NEWS_IMAGES_BUCKET)
        .upload(path, file, { contentType: file.type, upsert: false })
      if (error) throw new Error(`No se pudo subir una imagen: ${error.message}`)

      const { data } = supabase.storage.from(NEWS_IMAGES_BUCKET).getPublicUrl(path)
      return { ...image, src: data.publicUrl }
    })
  )
}

function toNewsRow(item) {
  return {
    id: item.id,
    d: item.d,
    cat: item.cat,
    theme: item.theme,
    t: item.t,
    x: item.x,
    images: item.images,
  }
}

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
  const [news, setNews] = useState(() => (supabaseConfigured ? SEED_NEWS : loadInitialNews()))
  const [storageError, setStorageError] = useState('')
  const [loadingNews, setLoadingNews] = useState(supabaseConfigured)
  const [cloudSession, setCloudSession] = useState(null)
  const [sessionExp, setSessionExp] = useState(() =>
    supabaseConfigured ? 0 : readValidSession()
  )
  const [lockUntil, setLockUntil] = useState(() => {
    if (supabaseConfigured) return 0
    const s = getLockoutState()
    return s.until > Date.now() ? s.until : 0
  })

  const admin = supabaseConfigured ? Boolean(cloudSession?.user) : sessionExp > 0

  const refreshSharedNews = useCallback(async () => {
    if (!supabase) return { ok: false, error: 'Supabase no está configurado.' }
    setLoadingNews(true)
    try {
      const { data, error } = await supabase
        .from('news')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error

      setNews(data.map((row) => normalizeItem(row)))
      setStorageError('')
      console.info('[PANGEA] Lectura de Supabase correcta.', { publications: data.length })
      return { ok: true }
    } catch (error) {
      console.error('[PANGEA] Falló la lectura de Supabase.', {
        code: error?.code,
        message: error?.message,
      })
      const message =
        error.code === 'PGRST205' ||
        error.message.includes("Could not find the table 'public.news'")
          ? 'Falta crear la tabla compartida. Ejecuta supabase/migrations/20261220160000_create_shared_news.sql en el SQL Editor de Supabase.'
          : `No se pudieron cargar las publicaciones compartidas: ${error.message}`
      setStorageError(message)
      return { ok: false, error: message }
    } finally {
      setLoadingNews(false)
    }
  }, [])

  useEffect(() => {
    if (!supabase) {
      console.warn('[PANGEA] Supabase no está configurado; las publicaciones se guardan solo en este navegador.')
      return undefined
    }

    console.info('[PANGEA] Supabase configurado; conectando con las publicaciones compartidas.')

    const { data: authData } = supabase.auth.onAuthStateChange((event, session) => {
      setCloudSession(session)
      setSessionExp(session?.expires_at ? session.expires_at * 1000 : 0)
      console.info('[PANGEA] Estado de sesión Supabase actualizado.', {
        event,
        authenticated: Boolean(session?.user),
      })
    })

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        console.error('[PANGEA] No se pudo comprobar la sesión Supabase.', {
          code: error.code,
          message: error.message,
        })
        setStorageError(`No se pudo verificar la sesión docente: ${error.message}`)
        return
      }
      setCloudSession(data.session)
      setSessionExp(data.session?.expires_at ? data.session.expires_at * 1000 : 0)
      console.info('[PANGEA] Comprobación de sesión Supabase completada.', {
        authenticated: Boolean(data.session?.user),
      })
    }).catch((error) => {
      console.error('[PANGEA] No se pudo comprobar la sesión Supabase.', {
        message: error?.message,
      })
      setStorageError(`No se pudo verificar la sesión docente: ${error.message}`)
    })

    refreshSharedNews()

    const channel = supabase
      .channel('shared-news')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'news' }, () => {
        console.info('[PANGEA] Cambio remoto detectado; actualizando publicaciones.')
        refreshSharedNews()
      })
      .subscribe((status) => {
        console.info('[PANGEA] Estado de actualizaciones en tiempo real:', status)
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setStorageError('No se pudo activar la actualización en tiempo real de las noticias.')
        }
      })

    return () => {
      authData.subscription.unsubscribe()
      supabase.removeChannel(channel)
    }
  }, [refreshSharedNews])

  // Cerrar sesión automáticamente al expirar el tiempo.
  useEffect(() => {
    if (supabase || !sessionExp) return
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

  const logout = useCallback(async () => {
    if (supabase) {
      try {
        const { error } = await supabase.auth.signOut()
        if (error) {
          setStorageError(`No se pudo cerrar la sesión: ${error.message}`)
          return { ok: false, error: error.message }
        }
        setCloudSession(null)
        setSessionExp(0)
        return { ok: true }
      } catch (error) {
        setStorageError(`No se pudo cerrar la sesión: ${error.message}`)
        return { ok: false, error: error.message }
      }
    }
    setSessionExp(0)
    try {
      sessionStorage.removeItem(SESSION_KEY)
    } catch {
      // ignore
    }
  }, [])

  const login = useCallback(async (email, password) => {
    if (supabase) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) {
          console.error('[PANGEA] Falló el inicio de sesión Supabase.', {
            code: error.code,
            message: error.message,
          })
          return { ok: false, error: error.message }
        }
        setCloudSession(data.session)
        setSessionExp(data.session?.expires_at ? data.session.expires_at * 1000 : 0)
        return { ok: true }
      } catch (error) {
        console.error('[PANGEA] Falló el inicio de sesión Supabase.', {
          message: error?.message,
        })
        return { ok: false, error: error.message || 'No se pudo iniciar sesión.' }
      }
    }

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

  const add = useCallback(async ({ t, x, cat, images, img, imgAlt, theme }) => {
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

    const item = {
      id: generateId(),
      d: formattedDate,
      cat: cleanCat,
      theme: NEWS_THEMES.some((th) => th.id === theme)
        ? theme
        : pickRandomThemeId(news[0]?.theme),
      t: cleanTitle,
      x: cleanContent,
      images: cleanImages,
      img: cleanImages[0]?.src || '',
      imgAlt: cleanImages[0]?.alt || '',
    }

    if (supabase) {
      try {
        const uploadedImages = await uploadNewsImages(item.images, item.id)
        const { data, error } = await supabase
          .from('news')
          .insert(toNewsRow({ ...item, images: uploadedImages }))
          .select()
          .single()
        if (error) throw error
        setNews((prev) => [normalizeItem(data), ...prev.filter((entry) => entry.id !== item.id)])
        setStorageError('')
        console.info('[PANGEA] Publicación guardada en Supabase.', { id: item.id })
      } catch (error) {
        console.error('[PANGEA] No se pudo guardar la publicación en Supabase.', {
          code: error?.code,
          message: error?.message,
        })
        const message = `No se pudo publicar la noticia: ${error.message}`
        setStorageError(message)
        return { ok: false, error: message }
      }
      return { ok: true }
    }

    commitNews((prev) => [item, ...prev])
    console.warn('[PANGEA] Publicación guardada solo en localStorage; no se compartirá.', {
      id: item.id,
    })
    return { ok: true }
  }, [commitNews, news])

  const update = useCallback(async (id, { t, x, cat, images, img, imgAlt, theme }) => {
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
    const currentItem = news.find((item) => item.id === id)
    if (!currentItem) return { ok: false, error: 'No se encontró la noticia que quieres editar.' }
    const updatedItem = {
      ...currentItem,
      t: cleanTitle,
      x: cleanContent,
      cat: cleanCat,
      images: cleanImages,
      img: cleanImages[0]?.src || '',
      imgAlt: cleanImages[0]?.alt || '',
      theme: NEWS_THEMES.some((th) => th.id === theme) ? theme : currentItem.theme,
    }

    if (supabase) {
      try {
        const uploadedImages = await uploadNewsImages(updatedItem.images, id)
        const { data, error } = await supabase
          .from('news')
          .update(toNewsRow({ ...updatedItem, images: uploadedImages }))
          .eq('id', id)
          .select()
          .single()
        if (error) throw error
        setNews((prev) => prev.map((item) => item.id === id ? normalizeItem(data) : item))
        setStorageError('')
      } catch (error) {
        const message = `No se pudo actualizar la noticia: ${error.message}`
        setStorageError(message)
        return { ok: false, error: message }
      }
      return { ok: true }
    }

    commitNews((prev) =>
      prev.map((item) => item.id === id ? updatedItem : item)
    )
    return { ok: true }
  }, [commitNews, news])

  const del = useCallback(async (id) => {
    if (supabase) {
      try {
        const { error } = await supabase.from('news').delete().eq('id', id)
        if (error) throw error
        setNews((prev) => prev.filter((item) => item.id !== id))
        setStorageError('')
        return { ok: true }
      } catch (error) {
        setStorageError(`No se pudo eliminar la noticia: ${error.message}`)
        return { ok: false, error: error.message }
      }
    }
    commitNews((prev) => prev.filter((item) => item.id !== id))
    return { ok: true }
  }, [commitNews])

  const recolor = useCallback(async (id) => {
    const currentItem = news.find((item) => item.id === id)
    if (!currentItem) return { ok: false, error: 'No se encontró la noticia.' }
    const theme = pickRandomThemeId(currentItem.theme)
    if (supabase) {
      try {
        const { error } = await supabase.from('news').update({ theme }).eq('id', id)
        if (error) throw error
        setNews((prev) => prev.map((item) => item.id === id ? { ...item, theme } : item))
        setStorageError('')
        return { ok: true }
      } catch (error) {
        setStorageError(`No se pudo cambiar el color: ${error.message}`)
        return { ok: false, error: error.message }
      }
    }
    commitNews((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, theme } : item
      )
    )
    return { ok: true }
  }, [commitNews, news])

  const importLocalNews = useCallback(async () => {
    if (!supabase) return { ok: false, error: 'Supabase no está configurado.' }
    try {
      const raw = localStorage.getItem(NEWS_KEY)
      if (!raw) return { ok: true, count: 0 }
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) {
        return { ok: false, error: 'Las publicaciones locales no tienen un formato válido.' }
      }
      const localItems = parsed.map((entry) => normalizeItem(entry)).filter(Boolean)
      const { data: existing, error: selectError } = await supabase.from('news').select('id')
      if (selectError) throw selectError
      const existingIds = new Set(existing.map((item) => item.id))
      const toImport = localItems.filter((item) => !existingIds.has(item.id))
      if (toImport.length === 0) return { ok: true, count: 0 }

      const rows = []
      for (const item of toImport) {
        const images = await uploadNewsImages(item.images, item.id)
        rows.push(toNewsRow({ ...item, images }))
      }
      const { error } = await supabase
        .from('news')
        .upsert(rows, { onConflict: 'id', ignoreDuplicates: true })
      if (error) throw error

      await refreshSharedNews()
      return { ok: true, count: toImport.length }
    } catch (error) {
      const message = `No se pudieron importar las noticias de este equipo: ${error.message}`
      setStorageError(message)
      return { ok: false, error: message }
    }
  }, [refreshSharedNews])

  return {
    news,
    admin,
    cloudEnabled: supabaseConfigured,
    loadingNews,
    sessionExp,
    lockUntil,
    storageError,
    login,
    logout,
    add,
    update,
    del,
    recolor,
    importLocalNews,
  }
}
