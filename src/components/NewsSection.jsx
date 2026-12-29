import { useEffect, useMemo, useRef, useState } from 'react'
import {
  NEWS_CATEGORIES,
  NEWS_THEMES,
  getNewsTheme,
  pickRandomThemeId,
} from '../data/pangea'
import {
  MAX_CAPTION_LENGTH,
  MAX_CONTENT_LENGTH,
  MAX_IMAGES_PER_POST,
  MAX_TITLE_LENGTH,
  processImageFile,
  sanitizeImageUrl,
} from '../utils/security'

const EMPTY_FORM = {
  t: '',
  x: '',
  cat: 'Comunicado',
  images: [],
  themeMode: 'random', // 'random' | themeId
}

const TURNSTILE_SITE_KEY = '0x4AAAAAAG5k9Aq2DPRV1s_9'
const TURNSTILE_ACTION = 'teacher_access_request'
let turnstileScriptPromise

function loadTurnstileScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!turnstileScriptPromise) {
    turnstileScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.defer = true
      script.onload = () => {
        if (window.turnstile) resolve(window.turnstile)
        else reject(new Error('Turnstile no se inicializó correctamente.'))
      }
      script.onerror = () => {
        script.remove()
        reject(new Error('No se pudo cargar el servicio Turnstile.'))
      }
      document.head.appendChild(script)
    }).catch((error) => {
      turnstileScriptPromise = null
      throw error
    })
  }
  return turnstileScriptPromise
}

function TurnstileWidget({ onToken }) {
  const containerRef = useRef(null)
  const widgetIdRef = useRef(null)
  const [widgetError, setWidgetError] = useState('')

  useEffect(() => {
    let cancelled = false
    setWidgetError('')
    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action: TURNSTILE_ACTION,
          callback: (token) => {
            setWidgetError('')
            onToken(token)
          },
          'expired-callback': () => onToken(''),
          'error-callback': () => {
            onToken('')
            setWidgetError('Turnstile no pudo validar la solicitud. Recarga el CAPTCHA e inténtalo de nuevo.')
          },
          'timeout-callback': () => onToken(''),
        })
      })
      .catch((error) => {
        if (!cancelled) setWidgetError(error.message)
      })

    return () => {
      cancelled = true
      if (widgetIdRef.current !== null && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current)
        widgetIdRef.current = null
      }
      onToken('')
    }
  }, [onToken])

  return (
    <div className="turnstile-widget">
      <div ref={containerRef} />
      {widgetError && <p className="alert-box" role="alert">{widgetError}</p>}
    </div>
  )
}

function MediaFrame({
  src,
  alt,
  className = '',
  loading,
  fit = 'contain',
}) {
  return (
    <div
      className={`media-frame ${className}`}
    >
      <img
        src={src}
        alt={alt}
        className="media-fg"
        loading={loading}
        style={{ objectFit: fit }}
      />
    </div>
  )
}

function ImageCarousel({
  images,
  frameClassName,
  onImageClick,
  showCaption = false,
  fit = 'contain',
}) {
  const [activeIndex, setActiveIndex] = useState(0)
  const imageKey = images.map((image) => image.src).join('|')
  const activeImage = images[activeIndex]

  useEffect(() => {
    setActiveIndex(0)
  }, [imageKey])

  useEffect(() => {
    if (images.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return undefined
    }
    const intervalId = setInterval(() => {
      setActiveIndex((index) => (index + 1) % images.length)
    }, 5000)
    return () => clearInterval(intervalId)
  }, [images.length])

  if (!activeImage) return null

  const frame = (
    <MediaFrame
      key={activeImage.src}
      src={activeImage.src}
      alt={activeImage.alt || 'Imagen de la noticia'}
      className={frameClassName}
      loading="lazy"
      fit={fit}
    />
  )

  return (
    <div className="image-carousel">
      {onImageClick ? (
        <button type="button" className="carousel-image" onClick={onImageClick}>
          {frame}
        </button>
      ) : (
        frame
      )}
      {images.length > 1 && (
        <div className="carousel-controls" aria-label="Controles de imágenes">
          <button
            type="button"
            className="carousel-arrow"
            onClick={() => setActiveIndex((index) => (index - 1 + images.length) % images.length)}
            aria-label="Imagen anterior"
          >
            ‹
          </button>
          <span aria-live="polite">
            {activeIndex + 1} / {images.length}
          </span>
          <button
            type="button"
            className="carousel-arrow"
            onClick={() => setActiveIndex((index) => (index + 1) % images.length)}
            aria-label="Imagen siguiente"
          >
            ›
          </button>
        </div>
      )}
      {showCaption && activeImage.alt && <figcaption>{activeImage.alt}</figcaption>}
    </div>
  )
}

export default function NewsSection({ N, showLogin, setShowLogin }) {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [passwordSetup, setPasswordSetup] = useState(() => {
    const hashType = new URLSearchParams(window.location.hash.slice(1)).get('type')
    const queryType = new URLSearchParams(window.location.search).get('type')
    return ['invite', 'recovery'].includes(hashType || queryType)
  })
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordNotice, setPasswordNotice] = useState('')
  const [authError, setAuthError] = useState('')
  const [checking, setChecking] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState(null)
  const [urlInput, setUrlInput] = useState('')
  const [formError, setFormError] = useState('')
  const [formNotice, setFormNotice] = useState('')
  const [showAccessRequest, setShowAccessRequest] = useState(false)
  const [requestSubmitting, setRequestSubmitting] = useState(false)
  const [requestError, setRequestError] = useState('')
  const [requestNotice, setRequestNotice] = useState('')
  const [captchaNonce, setCaptchaNonce] = useState(0)
  const [turnstileToken, setTurnstileToken] = useState('')
  const [reviewingRequestId, setReviewingRequestId] = useState('')
  const [managingUserId, setManagingUserId] = useState('')
  const [creatingUser, setCreatingUser] = useState(false)
  const [newUserName, setNewUserName] = useState('')
  const [newUserEmail, setNewUserEmail] = useState('')
  const [newUserPassword, setNewUserPassword] = useState('')
  const [newUserRole, setNewUserRole] = useState('teacher')
  const [reviewNotice, setReviewNotice] = useState('')
  const [reviewError, setReviewError] = useState('')
  const [imgBusy, setImgBusy] = useState(false)
  const [dragActive, setDragActive] = useState(false)

  const [filterCat, setFilterCat] = useState('Todas')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [selectedNews, setSelectedNews] = useState(null)

  const fileInputRef = useRef(null)
  const formRef = useRef(null)
  const showPasswordSetup = passwordSetup || N.passwordRecovery

  useEffect(() => {
    if (showPasswordSetup) setShowLogin(true)
  }, [showPasswordSetup, setShowLogin])

  // Tick del temporizador cuando el acceso está bloqueado o hay sesión docente activa.
  useEffect(() => {
    if (!N.admin) return
    const intervalMs = 30_000
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [N.admin])

  // Cerrar modal de lectura con Escape.
  useEffect(() => {
    if (!selectedNews) return
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedNews(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedNews])

  useEffect(() => {
    if (N.superadmin) N.loadAccessRequests()
  }, [N.superadmin, N.loadAccessRequests])

  const categoriesInUse = useMemo(() => {
    const set = new Set(N.news.map((item) => item.cat).filter(Boolean))
    return ['Todas', ...NEWS_CATEGORIES.filter((c) => set.has(c))]
  }, [N.news])

  const filteredNews = useMemo(() => {
    if (filterCat === 'Todas') return N.news
    return N.news.filter((item) => item.cat === filterCat)
  }, [N.news, filterCat])

  const handleLogin = async (e) => {
    e.preventDefault()
    if (checking) return
    setChecking(true)
    setAuthError('')
    const res = await N.login(email, pw)
    setChecking(false)
    if (res.ok) {
      setPw('')
      setShowLogin(false)
      setShowAccessRequest(false)
      setAuthError('')
    } else if (res.error) {
      setAuthError(res.error)
    }
  }

  const handlePasswordSetup = async (e) => {
    e.preventDefault()
    setAuthError('')
    setPasswordNotice('')
    if (newPassword !== confirmPassword) {
      setAuthError('Las contraseñas no coinciden.')
      return
    }

    setPasswordSaving(true)
    const result = await N.updatePassword(newPassword)
    setPasswordSaving(false)
    if (!result.ok) {
      setAuthError(result.error)
      return
    }

    setPasswordNotice('Contraseña establecida correctamente.')
    setPasswordSetup(false)
    N.clearPasswordRecovery()
    setNewPassword('')
    setConfirmPassword('')
    setShowLogin(false)
    window.history.replaceState({}, document.title, window.location.pathname)
  }

  const handleAccessRequest = async (e) => {
    e.preventDefault()
    setRequestError('')
    setRequestNotice('')
    setRequestSubmitting(true)
    const form = e.currentTarget
    const formData = new FormData(form)
    const password = String(formData.get('password') || '')
    const passwordConfirmation = String(formData.get('passwordConfirmation') || '')
    if (!turnstileToken) {
      setRequestSubmitting(false)
      setRequestError('Completa Turnstile antes de enviar la solicitud.')
      return
    }
    if (password.length < 12 || password.length > 128) {
      setRequestSubmitting(false)
      setRequestError('La contraseña debe tener entre 12 y 128 caracteres.')
      return
    }
    if (password !== passwordConfirmation) {
      setRequestSubmitting(false)
      setRequestError('Las contraseñas no coinciden.')
      return
    }

    const result = await N.requestTeacherAccess({
      fullName: String(formData.get('fullName') || ''),
      email: String(formData.get('email') || ''),
      password,
      turnstileToken,
    })
    setRequestSubmitting(false)
    setTurnstileToken('')
    setCaptchaNonce((nonce) => nonce + 1)
    if (!result.ok) {
      setRequestError(result.error)
      return
    }
    form.reset()
    setRequestNotice(
      'Solicitud enviada. El superusuario revisará tu cuenta; si la aprueba, podrás iniciar sesión con la contraseña que acabas de elegir.'
    )
  }

  const handleAccessReview = async (id, action) => {
    setReviewingRequestId(id)
    setReviewError('')
    setReviewNotice('')
    const result = await N.reviewAccessRequest(id, action)
    setReviewingRequestId('')
    if (!result.ok) {
      setReviewError(`No se pudo revisar la solicitud: ${result.error}`)
      return
    }
    setReviewNotice(
      action === 'approve'
        ? 'Solicitud aprobada. El docente ya puede iniciar sesión con la contraseña que eligió.'
        : 'Solicitud rechazada.'
    )
  }

  const handleCreateUser = async (e) => {
    e.preventDefault()
    if (creatingUser) return
    setReviewError('')
    setReviewNotice('')
    if (newUserPassword.length < 12 || newUserPassword.length > 128) {
      setReviewError('La contraseña debe tener entre 12 y 128 caracteres.')
      return
    }
    setCreatingUser(true)
    const result = await N.createManagedUser({
      fullName: newUserName,
      email: newUserEmail,
      password: newUserPassword,
      role: newUserRole,
    })
    setCreatingUser(false)
    if (!result.ok) {
      setReviewError(`No se pudo crear el usuario: ${result.error}`)
      return
    }
    setNewUserName('')
    setNewUserEmail('')
    setNewUserPassword('')
    setNewUserRole('teacher')
    setReviewNotice('Usuario creado y habilitado correctamente.')
  }

  const handleRoleChange = async (userId, nextRole) => {
    if (managingUserId) return
    setManagingUserId(userId)
    setReviewError('')
    setReviewNotice('')
    const result = await N.updateManagedUserRole(userId, nextRole)
    setManagingUserId('')
    if (!result.ok) {
      setReviewError(`No se pudo actualizar el rol: ${result.error}`)
      return
    }
    setReviewNotice(
      nextRole === 'superadmin'
        ? 'Usuario promovido a superusuario.'
        : 'Usuario actualizado a docente.'
    )
  }

  const handleDeleteUser = async (userId, label) => {
    if (managingUserId) return
    setManagingUserId(userId)
    setReviewError('')
    setReviewNotice('')
    const result = await N.deleteManagedUser(userId)
    setManagingUserId('')
    if (!result.ok) {
      setReviewError(`No se pudo eliminar a ${label}: ${result.error}`)
      return
    }
    setReviewNotice(`Usuario ${label} eliminado.`)
  }

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || [])
    if (files.length === 0 || imgBusy) return
    const remaining = MAX_IMAGES_PER_POST - form.images.length
    if (files.length > remaining) {
      setFormError(`Puedes añadir hasta ${MAX_IMAGES_PER_POST} imágenes por publicación.`)
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setFormError('')
    setImgBusy(true)
    try {
      const processedImages = await Promise.all(
        files.map(async (file) => ({
          src: await processImageFile(file),
          alt: file.name.replace(/\.[^.]+$/, '').slice(0, MAX_CAPTION_LENGTH),
          position: { x: 50, y: 50 },
        }))
      )
      setForm((prev) => ({ ...prev, images: [...prev.images, ...processedImages] }))
    } catch (err) {
      setFormError(err?.message || 'No se pudieron procesar las imágenes.')
    } finally {
      setImgBusy(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const applyImageUrl = () => {
    setFormError('')
    const clean = sanitizeImageUrl(urlInput)
    if (!clean) {
      setFormError('La URL debe ser válida y comenzar con https://')
      return
    }
    if (form.images.length >= MAX_IMAGES_PER_POST) {
      setFormError(`Puedes añadir hasta ${MAX_IMAGES_PER_POST} imágenes por publicación.`)
      return
    }
    setForm((prev) => ({
      ...prev,
      images: [...prev.images, { src: clean, alt: '', position: { x: 50, y: 50 } }],
    }))
    setUrlInput('')
  }

  const resetForm = () => {
    setForm(EMPTY_FORM)
    setEditingId(null)
    setUrlInput('')
    setFormError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setFormError('')
    setFormNotice('')
    setSubmitting(true)
    const payload = {
      t: form.t,
      x: form.x,
      cat: form.cat,
      images: form.images,
      theme: form.themeMode === 'random' ? pickRandomThemeId(N.news[0]?.theme) : form.themeMode,
    }
    let res
    try {
      res = editingId ? await N.update(editingId, payload) : await N.add(payload)
    } catch (error) {
      setFormError(error?.message || 'No se pudo guardar la noticia.')
      return
    } finally {
      setSubmitting(false)
    }
    if (!res.ok) {
      setFormError(res.error)
      return
    }
    setFormNotice(
      editingId
        ? 'Comunicado actualizado correctamente.'
        : 'Comunicado publicado con un color Pangea único.'
    )
    resetForm()
    setFilterCat('Todas')
  }

  const handleImportLocal = async () => {
    setFormError('')
    setFormNotice('')
    setImporting(true)
    const result = await N.importLocalNews()
    setImporting(false)
    if (!result.ok) {
      setFormError(result.error)
      return
    }
    setFormNotice(
      result.count
        ? `Se importaron ${result.count} publicaciones de este equipo.`
        : 'No hay publicaciones locales nuevas para importar.'
    )
  }

  const startEdit = (item) => {
    setEditingId(item.id)
    setForm({
      t: item.t,
      x: item.x,
      cat: item.cat,
      images: item.images || (item.img ? [{ src: item.img, alt: item.imgAlt || '' }] : []),
      themeMode: item.theme,
    })
    setFormError('')
    setFormNotice('')
    setConfirmDeleteId(null)
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const remainingSessionMin = N.sessionExp
    ? Math.max(1, Math.ceil((N.sessionExp - now) / 60000))
    : 30

  return (
    <div className="news-module">
      <div className="news-toolbar">
        <div className="filter-row" role="tablist" aria-label="Filtrar noticias por categoría">
          {categoriesInUse.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={filterCat === cat}
              className={`chip ${filterCat === cat ? 'on' : ''}`}
              onClick={() => setFilterCat(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="news-toolbar-actions">
          {!N.admin ? (
            <button
              type="button"
              className="btn-outline"
              onClick={() => {
                setShowLogin((v) => !v)
                setAuthError('')
              }}
            >
              {showLogin ? 'Cerrar acceso' : 'Acceso docente'}
            </button>
          ) : (
            <div className="admin-pill">
              <span>Docente · {remainingSessionMin} min</span>
              <button type="button" className="btn-link" onClick={N.logout}>
                Cerrar sesión
              </button>
            </div>
          )}
        </div>
      </div>

      {N.storageError && (
        <p className="alert-box" role="alert">
          {N.storageError}
        </p>
      )}
      {N.accountError && (
        <p className="alert-box" role="alert">
          {N.accountError}
        </p>
      )}
      {passwordNotice && (
        <p className="notice-box" role="status">
          {passwordNotice}
        </p>
      )}
      {N.cloudEnabled && N.loadingNews && (
        <p className="panel-hint" role="status">
          Cargando publicaciones compartidas…
        </p>
      )}

      {(showLogin || showPasswordSetup) && !N.cloudEnabled && (
        <p className="alert-box" role="alert">
          Faltan las variables públicas de Supabase en la configuración de Vercel o en .env.local.
          Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY y vuelve a desplegar.
        </p>
      )}
      {showPasswordSetup && N.cloudEnabled && (
        <form className="auth-panel" onSubmit={handlePasswordSetup}>
          <div className="panel-head">
            <div>
              <h3>Establecer contraseña</h3>
              <p>Elige una contraseña nueva para tu cuenta docente.</p>
            </div>
            <span className="sec-badge">Supabase Auth</span>
          </div>

          <label className="field">
            <span>Nueva contraseña</span>
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
              disabled={passwordSaving}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Confirmar contraseña</span>
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
              disabled={passwordSaving}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </label>
          {authError && (
            <p className="alert-box" role="alert">
              {authError}
            </p>
          )}
          <button type="submit" className="btn-primary" disabled={passwordSaving}>
            {passwordSaving ? 'Guardando...' : 'Guardar contraseña'}
          </button>
        </form>
      )}

      {!showPasswordSetup && !N.admin && showLogin && N.cloudEnabled && (
        <form className="auth-panel" onSubmit={handleLogin} autoComplete="off">
          <div className="panel-head">
            <div>
              <h3>Acceso exclusivo docente</h3>
              <p>
                Inicia sesión con una cuenta docente aprobada. Si todavía no tienes una, solicita
                acceso y el superusuario revisará tu solicitud.
              </p>
            </div>
            <span className="sec-badge">Supabase Auth</span>
          </div>

          <div className="auth-row">
            <input
              type="email"
              autoFocus
              required
              disabled={checking}
              placeholder="Correo de la cuenta docente"
              className="auth-email-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
            />
            <div className="pw-input-wrap">
              <input
                type={showPw ? 'text' : 'password'}
                autoComplete="current-password"
                required
                disabled={checking}
                placeholder="Contraseña de Supabase"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
              />
              <button
                type="button"
                className="pw-eye"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPw ? 'Ocultar' : 'Ver'}
              </button>
            </div>
            <button
              type="submit"
              className="btn-primary"
              disabled={checking}
            >
              {checking ? 'Verificando...' : 'Entrar'}
            </button>
          </div>

          {authError && (
            <p className="alert-box" role="alert">
              {authError}
            </p>
          )}
          <p className="panel-hint">
            ¿Olvidaste tu contraseña? Contacta al superusuario para restablecerla; el sistema no envía correos.
          </p>
          <button
            type="button"
            className="btn-link"
            onClick={() => {
              setShowAccessRequest((open) => !open)
              setRequestError('')
              setRequestNotice('')
            }}
          >
            {showAccessRequest ? 'Cerrar solicitud de acceso' : 'Solicitar acceso docente'}
          </button>
        </form>
      )}

      {!showPasswordSetup && !N.admin && showLogin && N.cloudEnabled && showAccessRequest && (
        <form className="auth-panel" onSubmit={handleAccessRequest}>
          <div className="panel-head">
            <div>
              <h3>Solicitar acceso docente</h3>
              <p>
                Elige tu contraseña al registrarte. La cuenta quedará pendiente hasta que el
                superusuario revise y apruebe tu solicitud; no se enviarán correos.
              </p>
            </div>
            <span className="sec-badge">Cloudflare Turnstile</span>
          </div>

          <label className="field">
            <span>Nombre del profesor</span>
            <input
              name="fullName"
              type="text"
              autoComplete="name"
              maxLength={120}
              minLength={2}
              required
              placeholder="Nombre completo"
            />
          </label>
          <label className="field">
            <span>Correo electrónico</span>
            <input
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              placeholder="profesor@universidad.edu.co"
            />
          </label>
          <label className="field">
            <span>Contraseña</span>
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              placeholder="Mínimo 12 caracteres"
            />
          </label>
          <label className="field">
            <span>Confirmar contraseña</span>
            <input
              name="passwordConfirmation"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              placeholder="Repite la contraseña"
            />
          </label>
          <TurnstileWidget
            key={captchaNonce}
            onToken={setTurnstileToken}
          />
          {requestError && (
            <p className="alert-box" role="alert">
              {requestError}
            </p>
          )}
          {requestNotice && <p className="notice-box" role="status">{requestNotice}</p>}
          <button type="submit" className="btn-primary" disabled={requestSubmitting}>
            {requestSubmitting ? 'Enviando solicitud...' : 'Enviar solicitud'}
          </button>
        </form>
      )}

      {N.superadmin && (
        <section className="composer-panel access-requests-panel">
          <div className="panel-head">
            <div>
              <h3>Solicitudes de acceso docente</h3>
              <p>Aprueba las cuentas docentes que hayas verificado o rechaza las solicitudes.</p>
            </div>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={N.loadAccessRequests}
              disabled={N.accessRequestsLoading}
            >
              {N.accessRequestsLoading ? 'Actualizando...' : 'Actualizar lista'}
            </button>
          </div>
          {reviewError && <p className="alert-box" role="alert">{reviewError}</p>}
          {reviewNotice && <p className="notice-box" role="status">{reviewNotice}</p>}
          {N.accessRequestsLoading ? (
            <p className="panel-hint">Cargando solicitudes...</p>
          ) : N.accessRequests.length === 0 ? (
            <p className="panel-hint">No hay solicitudes pendientes.</p>
          ) : (
            <div className="access-request-list">
              {N.accessRequests.map((request) => (
                <article className="access-request-item" key={request.id}>
                  <div>
                    <strong>{request.full_name}</strong>
                    <p>{request.email}</p>
                    <small>
                      Solicitado el {new Date(request.requested_at).toLocaleString('es-CO')}
                    </small>
                  </div>
                  <div className="form-actions">
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      onClick={() => handleAccessReview(request.id, 'approve')}
                      disabled={Boolean(reviewingRequestId)}
                    >
                      {reviewingRequestId === request.id ? 'Procesando...' : 'Aprobar'}
                    </button>
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      onClick={() => handleAccessReview(request.id, 'reject')}
                      disabled={Boolean(reviewingRequestId)}
                    >
                      Rechazar
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="access-users">
            <h4>Agregar nuevo usuario</h4>
            <form className="composer-form" onSubmit={handleCreateUser}>
              <div className="form-grid">
                <label className="field">
                  <span>Nombre completo</span>
                  <input
                    type="text"
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="Nombre del docente o administrador"
                    minLength={2}
                    maxLength={120}
                    required
                  />
                </label>
                <label className="field">
                  <span>Correo electrónico</span>
                  <input
                    type="email"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="usuario@unipamplona.edu.co"
                    maxLength={254}
                    required
                  />
                </label>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>Contraseña inicial (mín. 12 caracteres)</span>
                  <input
                    type="password"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    placeholder="Mínimo 12 caracteres"
                    minLength={12}
                    maxLength={128}
                    required
                  />
                </label>
                <label className="field">
                  <span>Rol</span>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value)}
                  >
                    <option value="teacher">Docente</option>
                    <option value="superadmin">Superusuario</option>
                  </select>
                </label>
              </div>
              <div className="form-actions">
                <button
                  type="submit"
                  className="btn-primary btn-sm"
                  disabled={creatingUser}
                >
                  {creatingUser ? 'Creando usuario...' : 'Agregar usuario'}
                </button>
              </div>
            </form>
          </div>
          <div className="access-users">
            <h4>Usuarios registrados</h4>
            {N.accessRequestsLoading ? (
              <p className="panel-hint">Cargando usuarios...</p>
            ) : N.accessUsers.length === 0 ? (
              <p className="panel-hint">Todavía no hay usuarios registrados.</p>
            ) : (
              <div className="access-request-list">
                {N.accessUsers.map((user) => {
                  const isSelf = user.user_id === N.currentUserId
                  const busy = managingUserId === user.user_id
                  const roleLabel =
                    user.role === 'superadmin'
                      ? 'Superusuario'
                      : user.role === 'pending'
                        ? 'Pendiente'
                        : 'Docente'
                  return (
                    <article className="access-request-item" key={user.user_id}>
                      <div>
                        <strong>{user.full_name}</strong>
                        <p>{user.email}</p>
                      </div>
                      <div className="form-actions">
                        <span className="sec-badge">{roleLabel}</span>
                        {!isSelf && user.role === 'pending' && (
                          <button
                            type="button"
                            className="btn-primary btn-sm"
                            onClick={() => handleRoleChange(user.user_id, 'teacher')}
                            disabled={Boolean(managingUserId)}
                          >
                            {busy ? 'Procesando...' : 'Aprobar docente'}
                          </button>
                        )}
                        {!isSelf && user.role !== 'pending' && (
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            onClick={() =>
                              handleRoleChange(
                                user.user_id,
                                user.role === 'superadmin' ? 'teacher' : 'superadmin'
                              )
                            }
                            disabled={Boolean(managingUserId)}
                          >
                            {user.role === 'superadmin' ? 'Pasar a docente' : 'Hacer superusuario'}
                          </button>
                        )}
                        {!isSelf && (
                          <button
                            type="button"
                            className="btn-danger btn-sm"
                            onClick={() => handleDeleteUser(user.user_id, user.email)}
                            disabled={Boolean(managingUserId)}
                          >
                            Eliminar
                          </button>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {N.admin && (
        <div className="composer-panel" ref={formRef}>
          <div className="panel-head">
            <div>
              <h3>{editingId ? 'Editar noticia' : 'Publicar nueva noticia'}</h3>
              <p>
                Añade título, categoría, imagen opcional (comprimida y validada) y contenido seguro
                en texto plano.
              </p>
            </div>
            {N.cloudEnabled && (
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={handleImportLocal}
                disabled={importing}
              >
                {importing ? 'Importando...' : 'Importar noticias de este equipo'}
              </button>
            )}
            <span className="sec-badge ok">Sesión protegida</span>
          </div>

          <form onSubmit={handleSubmit} className="composer-form">
            <div className="form-grid">
              <label className="field span-2">
                <span>
                  Título <small>({form.t.length}/{MAX_TITLE_LENGTH})</small>
                </span>
                <input
                  required
                  maxLength={MAX_TITLE_LENGTH}
                  placeholder="Ej. Participación de PANGEA en el Congreso de Geofísica"
                  value={form.t}
                  onChange={(e) => setForm((prev) => ({ ...prev, t: e.target.value }))}
                />
              </label>

              <label className="field">
                <span>Categoría</span>
                <select
                  value={form.cat}
                  onChange={(e) => setForm((prev) => ({ ...prev, cat: e.target.value }))}
                >
                  {NEWS_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <div className="field">
                <span>Color de la tarjeta</span>
                <div className="color-picker-row">
                  <button
                    type="button"
                    className={`swatch-random ${form.themeMode === 'random' ? 'on' : ''}`}
                    onClick={() => setForm((prev) => ({ ...prev, themeMode: 'random' }))}
                    title="Asignar color aleatorio de la paleta Pangea"
                  >
                    Aleatorio
                  </button>
                  {NEWS_THEMES.map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      className={`swatch ${form.themeMode === th.id ? 'on' : ''}`}
                      style={{ '--sw': th.accent }}
                      title={th.name}
                      aria-label={`Color ${th.name}`}
                      onClick={() => setForm((prev) => ({ ...prev, themeMode: th.id }))}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="field">
              <span>
                Imágenes (opcional · hasta {MAX_IMAGES_PER_POST}, JPG, PNG o WebP; máx. 8 MB cada una)
              </span>
              <div
                className={`dropzone ${dragActive ? 'drag' : ''} ${form.images.length ? 'has-img' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                  handleFiles(e.dataTransfer.files)
                }}
              >
                {form.images.length ? (
                  <div className="image-preview-list">
                    {form.images.map((image, index) => (
                      <div className="img-preview-box" key={`${image.src}-${index}`}>
                        <div className="img-preview-actions">
                          <div className="image-preview-copy">
                            <strong>Vista previa de la publicación · imagen {index + 1}</strong>
                            <span>La imagen se muestra completa en la publicación, sin recortar sus bordes.</span>
                          </div>
                          <MediaFrame
                            src={image.src}
                            alt={`Vista previa de la imagen ${index + 1}`}
                            className="media-card"
                            fit="contain"
                          />
                          <label>
                            <span>Descripción de la imagen {index + 1}</span>
                            <input
                              type="text"
                              maxLength={MAX_CAPTION_LENGTH}
                              placeholder="Descripción breve / pie de foto (opcional)"
                              value={image.alt}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  images: prev.images.map((entry, entryIndex) =>
                                    entryIndex === index ? { ...entry, alt: e.target.value } : entry
                                  ),
                                }))
                              }
                            />
                          </label>
                          <button
                            type="button"
                            className="btn-danger btn-sm"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                images: prev.images.filter((_, entryIndex) => entryIndex !== index),
                              }))
                            }
                          >
                            Quitar imagen
                          </button>
                        </div>
                      </div>
                    ))}
                    <p className="image-count">
                      {form.images.length} de {MAX_IMAGES_PER_POST} imágenes
                    </p>
                  </div>
                ) : (
                  <div className="dropzone-empty">
                    <p>
                      {imgBusy
                        ? 'Validando y optimizando imágenes...'
                        : 'Arrastra varias imágenes aquí o selecciónalas desde tu equipo'}
                    </p>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  hidden
                  onChange={(e) => handleFiles(e.target.files)}
                />
                <button
                  type="button"
                  className="btn-secondary btn-sm dropzone-add-button"
                  disabled={imgBusy || form.images.length >= MAX_IMAGES_PER_POST}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {imgBusy ? 'Procesando imágenes...' : form.images.length ? 'Añadir imágenes' : 'Subir imágenes'}
                </button>
              </div>

              {form.images.length < MAX_IMAGES_PER_POST && (
                <div className="url-row">
                  <input
                    type="url"
                    placeholder="O añade una URL segura (https://...)"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    onClick={applyImageUrl}
                    disabled={!urlInput.trim()}
                  >
                    Usar URL
                  </button>
                </div>
              )}
              <small className="panel-hint">
                Por seguridad se rechazan archivos SVG/HTML y cualquier imagen subida se re-codifica
                para eliminar metadatos y scripts ocultos.
              </small>
            </div>

            <label className="field">
              <span>
                Contenido <small>({form.x.length}/{MAX_CONTENT_LENGTH})</small>
              </span>
              <textarea
                required
                rows={4}
                maxLength={MAX_CONTENT_LENGTH}
                placeholder="Escribe los detalles de la noticia, fechas, lugar o instrucciones..."
                value={form.x}
                onChange={(e) => setForm((prev) => ({ ...prev, x: e.target.value }))}
              />
            </label>

            {formError && (
              <p className="alert-box" role="alert">
                {formError}
              </p>
            )}
            {formNotice && <p className="notice-box">{formNotice}</p>}

            <div className="form-actions">
              <button type="submit" className="btn-primary" disabled={imgBusy || submitting}>
                {submitting
                  ? 'Guardando...'
                  : editingId
                    ? 'Guardar cambios'
                    : 'Publicar noticia'}
              </button>
              {editingId && (
                <button type="button" className="btn-ghost" onClick={resetForm}>
                  Cancelar edición
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {filteredNews.length === 0 ? (
        <div className="empty-state">
          <p>Aún no hay noticias en esta categoría.</p>
        </div>
      ) : (
        <div className="news-grid">
          {filteredNews.map((item) => {
            const theme = getNewsTheme(item.theme)
            const isLong = item.x.length > 210
            const preview = isLong ? `${item.x.slice(0, 210).trimEnd()}…` : item.x
            const images = item.images || (item.img ? [{ src: item.img, alt: item.imgAlt || '' }] : [])

            return (
              <article
                key={item.id}
                className="news-card"
                style={{
                  '--n-accent': theme.accent,
                  '--n-bg': theme.bg,
                  '--n-ink': theme.ink,
                  '--n-soft': theme.soft,
                }}
              >
                {images.length > 0 && (
                  <ImageCarousel
                    images={images}
                    frameClassName="media-card"
                    onImageClick={() => setSelectedNews(item)}
                    fit="contain"
                  />
                )}

                <div className="news-body">
                  <div className="news-meta">
                    <span className="news-cat">{item.cat}</span>
                    <time>{item.d}</time>
                  </div>

                  <h3>{item.t}</h3>
                  <p className="news-text">{preview}</p>

                  <div className="news-card-foot">
                    {(isLong || images.length > 0) && (
                      <button
                        type="button"
                        className="news-read-btn"
                        onClick={() => setSelectedNews(item)}
                      >
                        Leer completo →
                      </button>
                    )}

                    {N.admin && (
                      <div className="news-admin-actions">
                        <button
                          type="button"
                          className="btn-card"
                          title="Cambiar color aleatoriamente"
                          onClick={() => N.recolor(item.id)}
                        >
                          Cambiar color
                        </button>
                        <button
                          type="button"
                          className="btn-card"
                          onClick={() => startEdit(item)}
                        >
                          Editar
                        </button>
                        {confirmDeleteId === item.id ? (
                          <span className="confirm-del">
                            <button
                              type="button"
                              className="btn-danger btn-xs"
                              onClick={() => {
                                N.del(item.id)
                                setConfirmDeleteId(null)
                                if (editingId === item.id) resetForm()
                              }}
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              className="btn-card"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              No
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn-card danger"
                            onClick={() => setConfirmDeleteId(item.id)}
                          >
                            Eliminar
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {selectedNews && (() => {
        const theme = getNewsTheme(selectedNews.theme)
        const images = selectedNews.images || (
          selectedNews.img ? [{ src: selectedNews.img, alt: selectedNews.imgAlt || '' }] : []
        )
        return (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="news-modal-title"
            onClick={() => setSelectedNews(null)}
          >
            <div
              className="modal-card"
              style={{
                '--n-accent': theme.accent,
                '--n-bg': theme.bg,
                '--n-ink': theme.ink,
                '--n-soft': theme.soft,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="modal-close"
                onClick={() => setSelectedNews(null)}
                aria-label="Cerrar noticia"
              >
                ×
              </button>
              {images.length > 0 && (
                <figure className="modal-figure">
                  <ImageCarousel
                    images={images}
                    frameClassName="media-modal"
                    showCaption
                  />
                </figure>
              )}
              <div className="modal-content">
                <div className="news-meta">
                  <span className="news-cat">{selectedNews.cat}</span>
                  <time>{selectedNews.d}</time>
                </div>
                <h3 id="news-modal-title">{selectedNews.t}</h3>
                {selectedNews.x.split('\n\n').map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
