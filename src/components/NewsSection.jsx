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
  createPasswordHashEntry,
  evaluatePasswordStrength,
  formatRemainingSeconds,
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

function MediaFrame({
  src,
  alt,
  className = '',
  loading,
  fit = 'contain',
  position = { x: 50, y: 50 },
  frameRef,
  interactionHandlers,
}) {
  const objectPosition = `${position.x}% ${position.y}%`
  return (
    <div
      ref={frameRef}
      className={`media-frame ${className}`}
      {...interactionHandlers}
    >
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className="media-bg"
        loading={loading}
        style={{ objectPosition }}
      />
      <img
        src={src}
        alt={alt}
        className="media-fg"
        loading={loading}
        style={{ objectFit: fit, objectPosition }}
      />
    </div>
  )
}

function ImageCropEditor({ image, onPositionChange }) {
  const frameRef = useRef(null)
  const dragRef = useRef(null)
  const position = image.position || { x: 50, y: 50 }

  const startDrag = (event) => {
    const source = frameRef.current?.querySelector('.media-fg')
    const viewport = event.currentTarget.getBoundingClientRect()
    if (!source?.naturalWidth || !source?.naturalHeight) return

    const scale = Math.max(
      viewport.width / source.naturalWidth,
      viewport.height / source.naturalHeight
    )
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      positionX: position.x,
      positionY: position.y,
      overflowX: Math.max(0, source.naturalWidth * scale - viewport.width),
      overflowY: Math.max(0, source.naturalHeight * scale - viewport.height),
    }
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const moveImage = (event) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const clamp = (value) => Math.round(Math.max(0, Math.min(100, value)))
    onPositionChange({
      x: drag.overflowX
        ? clamp(drag.positionX - ((event.clientX - drag.startX) / drag.overflowX) * 100)
        : drag.positionX,
      y: drag.overflowY
        ? clamp(drag.positionY - ((event.clientY - drag.startY) / drag.overflowY) * 100)
        : drag.positionY,
    })
  }

  return (
    <div className="crop-editor">
      <MediaFrame
        src={image.src}
        alt={`Previsualización del encuadre de ${image.alt || 'la imagen'}`}
        className="media-card crop-select-frame"
        fit="cover"
        position={position}
        frameRef={frameRef}
        interactionHandlers={{
          onPointerDown: startDrag,
          onPointerMove: moveImage,
          onPointerUp: () => {
            dragRef.current = null
          },
          onPointerCancel: () => {
            dragRef.current = null
          },
        }}
      />
      <button
        type="button"
        className="btn-ghost btn-sm"
        onClick={() => onPositionChange({ x: 50, y: 50 })}
      >
        Centrar encuadre
      </button>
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
      position={activeImage.position}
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

function PasswordHashHelper() {
  const [open, setOpen] = useState(false)
  const [nextPw, setNextPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [generated, setGenerated] = useState(null)
  const [copied, setCopied] = useState(false)

  const strength = useMemo(() => evaluatePasswordStrength(nextPw), [nextPw])

  const generate = async (e) => {
    e.preventDefault()
    if (nextPw.length < 10) return
    setBusy(true)
    setCopied(false)
    try {
      const entry = await createPasswordHashEntry(nextPw)
      setGenerated(entry)
      setNextPw('')
    } finally {
      setBusy(false)
    }
  }

  const copyEnv = async () => {
    if (!generated) return
    const text = `VITE_PANGEA_AUTH_SALT=${generated.salt}\nVITE_PANGEA_AUTH_HASH=${generated.hash}\nVITE_PANGEA_AUTH_ITERATIONS=${generated.iterations}`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="pw-helper">
      <button
        type="button"
        className="btn-ghost btn-sm"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {open ? 'Ocultar generador de hash' : 'Cambiar contraseña docente (generar hash)'}
      </button>

      {open && (
        <div className="pw-helper-body">
          <p className="helper-note">
            La página nunca almacena la contraseña en texto plano. Genera un hash seguro{' '}
            <strong>PBKDF2-SHA256</strong> y reemplaza los valores en{' '}
            <code>src/config/auth.js</code> o en tu archivo <code>.env</code> al publicar.
          </p>
          <form onSubmit={generate} className="pw-gen-form">
            <div className="pw-input-wrap">
              <input
                type={showPw ? 'text' : 'password'}
                placeholder="Nueva contraseña (mínimo 10 caracteres)"
                value={nextPw}
                onChange={(e) => setNextPw(e.target.value)}
                autoComplete="new-password"
                minLength={10}
                required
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
            {nextPw && (
              <div className={`strength strength-${strength.score}`}>
                <div className="strength-bar">
                  <span style={{ width: `${(strength.score / 5) * 100}%` }} />
                </div>
                <small>
                  Seguridad: <strong>{strength.label}</strong> (usa mayúsculas, minúsculas, números
                  y símbolos)
                </small>
              </div>
            )}
            <button type="submit" className="btn-secondary btn-sm" disabled={busy || nextPw.length < 10}>
              {busy ? 'Generando...' : 'Generar hash seguro'}
            </button>
          </form>

          {generated && (
            <div className="hash-result">
              <pre>{`VITE_PANGEA_AUTH_SALT=${generated.salt}
VITE_PANGEA_AUTH_HASH=${generated.hash}
VITE_PANGEA_AUTH_ITERATIONS=${generated.iterations}`}</pre>
              <button type="button" className="btn-primary btn-sm" onClick={copyEnv}>
                {copied ? 'Copiado al portapapeles' : 'Copiar configuración .env'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function NewsSection({ N, showLogin, setShowLogin }) {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [showPw, setShowPw] = useState(false)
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
  const [imgBusy, setImgBusy] = useState(false)
  const [dragActive, setDragActive] = useState(false)

  const [filterCat, setFilterCat] = useState('Todas')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [selectedNews, setSelectedNews] = useState(null)

  const fileInputRef = useRef(null)
  const formRef = useRef(null)

  const lockedMs = Math.max(0, (N.lockUntil || 0) - now)
  const isLocked = lockedMs > 0

  // Tick del temporizador cuando el acceso está bloqueado o hay sesión docente activa.
  useEffect(() => {
    const hasLock = N.lockUntil && N.lockUntil > Date.now()
    if (!hasLock && !N.admin) return
    const intervalMs = hasLock ? 1000 : 30_000
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [N.lockUntil, N.admin])

  // Cerrar modal de lectura con Escape.
  useEffect(() => {
    if (!selectedNews) return
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedNews(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedNews])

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
    if (isLocked || checking) return
    setChecking(true)
    setAuthError('')
    const res = await N.login(email, pw)
    setChecking(false)
    if (res.ok) {
      setPw('')
      setShowLogin(false)
      setAuthError('')
    } else if (res.lockedUntil) {
      setNow(Date.now())
      setPw('')
      setAuthError('Demasiados intentos fallidos. Acceso bloqueado temporalmente.')
    } else if (res.error) {
      setAuthError(res.error)
    } else {
      setAuthError(
        `Contraseña incorrecta. ${
          res.remaining === 1
            ? 'Te queda 1 intento antes del bloqueo.'
            : `Te quedan ${res.remaining} intentos antes del bloqueo.`
        }`
      )
    }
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
      {!N.cloudEnabled && (
        <p className="alert-box" role="status">
          Modo local: las noticias solo se guardan en este navegador. Configura Supabase para
          compartirlas con los visitantes.
        </p>
      )}
      {N.cloudEnabled && N.loadingNews && (
        <p className="panel-hint" role="status">
          Cargando publicaciones compartidas…
        </p>
      )}

      {!N.admin && showLogin && (
        <form className="auth-panel" onSubmit={handleLogin} autoComplete="off">
          <div className="panel-head">
            <div>
              <h3>Acceso exclusivo docente</h3>
              <p>
                {N.cloudEnabled
                  ? 'Inicia sesión con la cuenta docente de Supabase para publicar y administrar noticias. Si aún no tienes una, créala en Supabase → Authentication → Users.'
                  : 'Solo la persona con la contraseña verificada puede publicar, editar o eliminar noticias.'}
              </p>
            </div>
            <span className="sec-badge">{N.cloudEnabled ? 'Supabase Auth' : 'PBKDF2-SHA256'}</span>
          </div>

          <div className="auth-row">
            {N.cloudEnabled && (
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
            )}
            <div className="pw-input-wrap">
              <input
                type={showPw ? 'text' : 'password'}
                autoFocus={!N.cloudEnabled}
                required
                disabled={(!N.cloudEnabled && isLocked) || checking}
                placeholder={N.cloudEnabled ? 'Contraseña de Supabase' : 'Contraseña docente'}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                autoComplete="current-password"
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
              disabled={(!N.cloudEnabled && isLocked) || checking}
            >
              {checking ? 'Verificando...' : 'Entrar'}
            </button>
          </div>

          {!N.cloudEnabled && isLocked && (
            <p className="alert-box" role="alert">
              Acceso bloqueado temporalmente por seguridad. Intenta nuevamente en{' '}
              <strong>{formatRemainingSeconds(lockedMs)}</strong>.
            </p>
          )}
          {!isLocked && authError && (
            <p className="alert-box" role="alert">
              {authError}
            </p>
          )}
        </form>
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
                          <div className="crop-preview-copy">
                            <strong>Vista previa de la publicación · imagen {index + 1}</strong>
                            <span>Arrastra la imagen dentro del marco para elegir qué parte se verá.</span>
                          </div>
                          <ImageCropEditor
                            image={image}
                            onPositionChange={(position) =>
                              setForm((prev) => ({
                                ...prev,
                                images: prev.images.map((entry, entryIndex) =>
                                  entryIndex === index ? { ...entry, position } : entry
                                ),
                              }))
                            }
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

          {!N.cloudEnabled && <PasswordHashHelper />}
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
                    fit="cover"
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
