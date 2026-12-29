import { useEffect, useState, useCallback, useRef } from 'react'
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
  generateId,
  isPlainObject,
  sanitizeImageUrl,
  sanitizeText,
  sanitizeTitle,
} from './utils/security'

const NEWS_KEY = 'pangea_news_v2'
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

async function getFunctionErrorMessage(error) {
  const response = error?.context
  if (response && typeof response.clone === 'function') {
    try {
      const body = await response.clone().json()
      if (typeof body?.error === 'string') return body.error
    } catch {
      // Use the function client's error below when the response is not JSON.
    }
  }
  return error?.message || 'La función de Supabase no respondió correctamente.'
}

export default function useNews() {
  const [news, setNews] = useState(SEED_NEWS)
  const [storageError, setStorageError] = useState('')
  const [loadingNews, setLoadingNews] = useState(supabaseConfigured)
  const [profile, setProfile] = useState(null)
  const [accountError, setAccountError] = useState('')
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [accessRequests, setAccessRequests] = useState([])
  const [accessUsers, setAccessUsers] = useState([])
  const [currentUserId, setCurrentUserId] = useState('')
  const [accessRequestsLoading, setAccessRequestsLoading] = useState(false)
  const profileRequestId = useRef(0)
  const [sessionExp, setSessionExp] = useState(0)

  const admin = supabaseConfigured
    ? ['teacher', 'superadmin'].includes(profile?.role)
    : false
  const superadmin = supabaseConfigured && profile?.role === 'superadmin'

  const loadProfile = useCallback(async (session) => {
    const requestId = ++profileRequestId.current
    if (!session?.user) {
      setProfile(null)
      setAccountError('')
      return null
    }

    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('full_name, role')
        .eq('user_id', session.user.id)
        .maybeSingle()
      if (error) throw error
      if (requestId !== profileRequestId.current) return null

      setProfile(data)
      setAccountError(
        data?.role === 'pending' || !data
          ? 'Tu cuenta todavía no tiene acceso docente aprobado.'
          : ''
      )
      return data
    } catch (error) {
      if (requestId === profileRequestId.current) {
        setProfile(null)
        setAccountError(`No se pudo verificar el permiso de la cuenta: ${error.message}`)
      }
      return null
    }
  }, [])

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
      console.error(
        '[PANGEA] Supabase no está configurado; revisa las variables públicas VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en el entorno de compilación.'
      )
      return undefined
    }

    console.info('[PANGEA] Supabase configurado; conectando con las publicaciones compartidas.')

    const { data: authData } = supabase.auth.onAuthStateChange((event, session) => {
      setSessionExp(session?.expires_at ? session.expires_at * 1000 : 0)
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
      if (!session) {
        setProfile(null)
        setAccountError('')
      } else {
        Promise.resolve().then(() => loadProfile(session))
      }
      console.info('[PANGEA] Estado de sesión Supabase actualizado.', {
        event,
        authenticated: Boolean(session?.user),
      })
    })

    supabase.auth.getSession().then(async ({ data, error }) => {
      if (error) {
        console.error('[PANGEA] No se pudo comprobar la sesión Supabase.', {
          code: error.code,
          message: error.message,
        })
        setStorageError(`No se pudo verificar la sesión docente: ${error.message}`)
        return
      }
      setSessionExp(data.session?.expires_at ? data.session.expires_at * 1000 : 0)
      await loadProfile(data.session)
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
  }, [loadProfile, refreshSharedNews])

  const logout = useCallback(async () => {
    if (supabase) {
      try {
        const { error } = await supabase.auth.signOut()
        if (error) {
          setStorageError(`No se pudo cerrar la sesión: ${error.message}`)
          return { ok: false, error: error.message }
        }
        setSessionExp(0)
        setProfile(null)
        return { ok: true }
      } catch (error) {
        setStorageError(`No se pudo cerrar la sesión: ${error.message}`)
        return { ok: false, error: error.message }
      }
    }
    return { ok: false, error: 'Supabase no está configurado; no hay una sesión que cerrar.' }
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
        setSessionExp(data.session?.expires_at ? data.session.expires_at * 1000 : 0)
        const signedInProfile = await loadProfile(data.session)
        if (!['teacher', 'superadmin'].includes(signedInProfile?.role)) {
          await supabase.auth.signOut()
          return {
            ok: false,
            error: 'Tu cuenta todavía no tiene acceso docente aprobado.',
          }
        }
        return { ok: true }
      } catch (error) {
        console.error('[PANGEA] Falló el inicio de sesión Supabase.', {
          message: error?.message,
        })
        return { ok: false, error: error.message || 'No se pudo iniciar sesión.' }
      }
    }

    return {
      ok: false,
      error: 'Supabase no está configurado; no se puede iniciar sesión ni publicar.',
    }
  }, [loadProfile])

  const updatePassword = useCallback(async (password) => {
    if (!supabase) return { ok: false, error: 'Supabase no está configurado.' }
    if (typeof password !== 'string' || password.length < 12) {
      return { ok: false, error: 'La contraseña debe tener al menos 12 caracteres.' }
    }

    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error.message || 'No se pudo guardar la contraseña.' }
    }
  }, [])

  const clearPasswordRecovery = useCallback(() => setPasswordRecovery(false), [])

  const requestTeacherAccess = useCallback(async ({
    fullName,
    email,
    password,
    turnstileToken,
  }) => {
    if (!supabase) return { ok: false, error: 'Supabase no está configurado.' }
    try {
      const { data, error } = await supabase.functions.invoke('teacher-access-request', {
        body: { mode: 'submit', fullName, email, password, turnstileToken },
      })
      if (error) throw error
      if (data?.error) return { ok: false, error: data.error }
      return { ok: true }
    } catch (error) {
      return { ok: false, error: await getFunctionErrorMessage(error) }
    }
  }, [])

  const loadAccessRequests = useCallback(async () => {
    if (!supabase || !superadmin) {
      return { ok: false, error: 'Solo el superusuario puede revisar solicitudes.' }
    }
    setAccessRequestsLoading(true)
    try {
      const { data, error } = await supabase.functions.invoke('manage-teacher-requests', {
        body: { action: 'list' },
      })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      setAccessRequests(data.requests || [])
      setAccessUsers(data.users || [])
      setCurrentUserId(data.currentUserId || '')
      return { ok: true }
    } catch (error) {
      const message = await getFunctionErrorMessage(error)
      setStorageError(`No se pudieron cargar las solicitudes: ${message}`)
      return { ok: false, error: message }
    } finally {
      setAccessRequestsLoading(false)
    }
  }, [superadmin])

  const manageAccessAction = useCallback(async (body) => {
    if (!supabase || !superadmin) {
      return { ok: false, error: 'Solo el superusuario puede administrar usuarios.' }
    }
    try {
      const { data, error } = await supabase.functions.invoke('manage-teacher-requests', {
        body,
      })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      const refreshed = await loadAccessRequests()
      if (!refreshed.ok) return refreshed
      return { ok: true }
    } catch (error) {
      return { ok: false, error: await getFunctionErrorMessage(error) }
    }
  }, [loadAccessRequests, superadmin])

  const reviewAccessRequest = useCallback(
    (id, action) => manageAccessAction({ action, id }),
    [manageAccessAction]
  )

  const createManagedUser = useCallback(
    ({ fullName, email, password, role }) =>
      manageAccessAction({ action: 'create_user', fullName, email, password, role }),
    [manageAccessAction]
  )

  const updateManagedUserRole = useCallback(
    (userId, role) => manageAccessAction({ action: 'update_role', userId, role }),
    [manageAccessAction]
  )

  const deleteManagedUser = useCallback(
    (userId) => manageAccessAction({ action: 'delete_user', userId }),
    [manageAccessAction]
  )

  const add = useCallback(async ({ t, x, cat, images, img, imgAlt, theme }) => {
    if (!supabaseConfigured) {
      return { ok: false, error: 'Supabase no está configurado; no se guardó la publicación.' }
    }
    if (!admin) {
      return { ok: false, error: 'Inicia sesión con una cuenta docente aprobada para publicar.' }
    }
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
  }, [admin, news])

  const update = useCallback(async (id, { t, x, cat, images, img, imgAlt, theme }) => {
    if (!supabaseConfigured) {
      return { ok: false, error: 'Supabase no está configurado; no se guardaron los cambios.' }
    }
    if (!admin) {
      return { ok: false, error: 'Inicia sesión con una cuenta docente aprobada para editar.' }
    }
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
  }, [admin, news])

  const del = useCallback(async (id) => {
    if (!supabaseConfigured) {
      return { ok: false, error: 'Supabase no está configurado; no se eliminó la publicación.' }
    }
    if (!admin) {
      return { ok: false, error: 'Inicia sesión con una cuenta docente aprobada para eliminar.' }
    }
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
  }, [admin])

  const recolor = useCallback(async (id) => {
    if (!supabaseConfigured) {
      return { ok: false, error: 'Supabase no está configurado; no se cambió el color.' }
    }
    if (!admin) {
      return { ok: false, error: 'Inicia sesión con una cuenta docente aprobada para editar.' }
    }
    const currentItem = news.find((item) => item.id === id)
    if (!currentItem) return { ok: false, error: 'No se encontró la noticia.' }
    const theme = pickRandomThemeId(currentItem.theme)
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
  }, [admin, news])

  const importLocalNews = useCallback(async () => {
    if (!supabase) return { ok: false, error: 'Supabase no está configurado.' }
    if (!admin) return { ok: false, error: 'Inicia sesión con una cuenta docente aprobada para importar.' }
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
  }, [admin, refreshSharedNews])

  return {
    news,
    admin,
    superadmin,
    cloudEnabled: supabaseConfigured,
    loadingNews,
    sessionExp,
    passwordRecovery,
    updatePassword,
    clearPasswordRecovery,
    storageError,
    accountError,
    accessRequests,
    accessUsers,
    currentUserId,
    accessRequestsLoading,
    loadAccessRequests,
    requestTeacherAccess,
    reviewAccessRequest,
    createManagedUser,
    updateManagedUserRole,
    deleteManagedUser,
    login,
    logout,
    add,
    update,
    del,
    recolor,
    importLocalNews,
  }
}
