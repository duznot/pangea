import { useEffect, useRef, useState } from 'react'
import useNews from './useNews'
import Menu from './components/Menu'
import Waves from './components/Waves'
import NewsSection from './components/NewsSection'
import {
  CORE_AXES,
  EQUIPMENT_CARDS,
  EXTENDED_TEAM,
  GROUP_HIGHLIGHTS,
  IMPACT_STATS,
  ML_METRICS,
  NAV,
  PROJECTS,
  PUBLICATIONS,
  RESEARCH_LINES,
  SELECTION_GUIDE,
  TEAM_MEMBERS,
  WAVE_SPECS,
} from './data/pangea'
import './styles.css'

const LOGO_URL = `${import.meta.env.BASE_URL}logo_pangea.png`
const ALT = 'PANGEA, Grupo de Investigación en Geología y Geofísica'
const CURRENT_YEAR = new Date().getFullYear()
const HASH_ALIASES = {
  noticia: 'noticias',
}

function resolveHashTarget(hash) {
  const raw = decodeURIComponent((hash || '').replace(/^#/, '')).trim()
  if (!raw || raw.includes('=')) return ''
  return HASH_ALIASES[raw.toLowerCase()] || raw
}

function useVisible() {
  const ref = useRef(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true)
          obs.disconnect()
        }
      },
      { threshold: 0.08 }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  return [ref, visible]
}

function SectionBand({ id, eyebrow, title, subtitle, color, alt = false, children }) {
  const [ref, visible] = useVisible()
  return (
    <section
      id={id}
      ref={ref}
      className={`band ${alt ? 'band-alt' : ''} rv ${visible ? 'in' : ''}`}
      style={{ '--c': color }}
    >
      <div className="container">
        <header className="section-head">
          <span className="eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
          {subtitle && <p className="section-sub">{subtitle}</p>}
        </header>
        {children}
      </div>
    </section>
  )
}

function Count({ to }) {
  const [ref, visible] = useVisible()
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!visible) return
    let start
    let rafId
    const step = (ts) => {
      start ??= ts
      const k = Math.min((ts - start) / 1400, 1)
      setN(Math.round(to * (1 - (1 - k) ** 3)))
      if (k < 1) rafId = requestAnimationFrame(step)
    }
    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [visible, to])
  return <b ref={ref}>{n}</b>
}

export default function App() {
  const [active, setActive] = useState('inicio')
  const [open, setOpen] = useState(false)
  const [showLogin, setShowLogin] = useState(false)
  const [compTab, setCompTab] = useState('ondas')
  const [progress, setProgress] = useState(0)
  const N = useNews()

  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActive(entry.target.id)
        })
      },
      { rootMargin: '-28% 0px -60% 0px' }
    )
    NAV.forEach(({ id }) => {
      const el = document.getElementById(id)
      if (el) obs.observe(el)
    })
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      setProgress(max > 0 ? window.scrollY / max : 0)
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        setActive('noticias')
      }
    }
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const scrollToHash = () => {
      const targetId = resolveHashTarget(window.location.hash)
      if (!targetId) return
      const el = document.getElementById(targetId)
      if (!el) return
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      if (NAV.some((item) => item.id === targetId)) {
        setActive(targetId)
      }
    }

    const rafId = requestAnimationFrame(scrollToHash)
    window.addEventListener('hashchange', scrollToHash)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(rafId)
      obs.disconnect()
      window.removeEventListener('hashchange', scrollToHash)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const openTeacherAccess = (e) => {
    if (e?.preventDefault) e.preventDefault()
    if (!N.admin) setShowLogin(true)
    document.getElementById('noticias')?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <>
      <div className="prog" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />

      <header className="topbar">
        <a href="#inicio" className="topbar-logo" aria-label="Ir al inicio de PANGEA">
          <img src={LOGO_URL} alt={ALT} />
        </a>
        <button
          type="button"
          aria-label="Abrir menú"
          aria-expanded={open}
          aria-controls="menu"
          onClick={() => setOpen((v) => !v)}
          className={`burger ${open ? 'x' : ''}`}
        >
          <i />
          <i />
          <i />
        </button>
      </header>

      <Menu
        active={active}
        open={open}
        setOpen={setOpen}
        isAdmin={N.admin}
        onOpenAccess={openTeacherAccess}
      />

      <div className="page-shell">
        <main>
          <section id="inicio" className="hero">
            <div className="container hero-grid">
              <div className="hero-copy">
                <span className="hero-pill">
                  <span className="dot-spectrum" aria-hidden="true" />
                  Universidad de Pamplona · Sello MinCiencias, Categoría C
                </span>
                <h1>
                  Explorando la Tierra a través de la <span>Física</span>
                </h1>
                <p className="hero-motto">
                  Formamos talento. Desciframos el subsuelo. Creamos el futuro.
                </p>
                <p className="lead">
                  Modelado matemático, geofísica aplicada y el futuro de la exploración subterránea.
                  Grupo de Investigación en Geología y Geofísica desde 2003.
                </p>
                <div className="hero-actions">
                  <a href="#computacional" className="btn-primary">
                    Línea computacional
                  </a>
                  <a href="#equipos" className="btn-outline">
                    Semillero y equipos
                  </a>
                  <a href="#noticias" className="btn-outline">
                    Noticias y tareas
                  </a>
                </div>
              </div>

              <div className="hero-panel" aria-label="Resumen del grupo PANGEA">
                <div className="hero-panel-bar" aria-hidden="true" />
                <img src={LOGO_URL} alt={ALT} className="hero-logo" />
                <div className="hero-facts">
                  <div>
                    <strong>2003</strong>
                    <span>Fundación</span>
                  </div>
                  <div>
                    <strong>Cat. C</strong>
                    <span>MinCiencias</span>
                  </div>
                  <div>
                    <strong>PT 103</strong>
                    <span>Semillero · Mar 2 p.m.</span>
                  </div>
                </div>
                <p className="hero-panel-note">
                  Director: <strong>Dr. Francisco Gamboa Ortega</strong> · Mueve el cursor sobre las
                  ondas sísmicas para interactuar.
                </p>
              </div>
            </div>

            <Waves variant="hero" />
          </section>

          <SectionBand
            id="grupo"
            eyebrow="Misión y ecosistema"
            title="El grupo PANGEA"
            subtitle="Combinamos investigación aplicada para la industria con formación académica de excelencia en Pamplona, Norte de Santander."
            color="#f47321"
          >
            <div className="group-layout">
              <div className="group-text">
                <p>
                  En nuestro <strong>ecosistema físico-geológico</strong> trabajan en sinergia
                  estudiantes y docentes de física, geología e ingeniería, con acceso directo a la{' '}
                  <strong>Litoteca Departamental</strong> y a laboratorios especializados.
                </p>
                <p>
                  Nuestro objetivo es entender el comportamiento del subsuelo aplicando física
                  matemática y computación científica, y formar investigadores de élite en
                  geociencias.
                </p>

                <div className="equation-box" aria-label="Intersección disciplinar de PANGEA">
                  <span>Geofísica aplicada</span>
                  <b>+</b>
                  <span>Geología</span>
                  <b>+</b>
                  <span>Ciencia de datos y modelamiento</span>
                  <b>=</b>
                  <strong>Soluciones territoriales</strong>
                </div>
              </div>

              <div className="highlights-grid">
                {GROUP_HIGHLIGHTS.map((h) => (
                  <article key={h.label} className="highlight-card" style={{ '--hc': h.color }}>
                    <span className="hc-label">{h.label}</span>
                    <strong>{h.value}</strong>
                    <p>{h.detail}</p>
                  </article>
                ))}
              </div>
            </div>
          </SectionBand>

          <SectionBand
            id="lineas"
            eyebrow="Áreas de trabajo"
            title="Líneas y ejes centrales"
            subtitle="Ocho líneas de investigación articuladas alrededor de cuatro ejes científicos principales."
            color="#8dd100"
            alt
          >
            <div className="axes-grid">
              {CORE_AXES.map((axis) => (
                <article key={axis.num} className="line-card" style={{ '--lc': axis.color }}>
                  <span className="line-num">Eje {axis.num}</span>
                  <h3>{axis.title}</h3>
                  <p>{axis.desc}</p>
                </article>
              ))}
            </div>

            <div className="lines-pill-wrap">
              <span className="pill-heading">Líneas declaradas</span>
              <ul className="lines-pills">
                {RESEARCH_LINES.map((line) => (
                  <li key={line.name} style={{ '--lc': line.color }}>
                    <i aria-hidden="true" />
                    {line.name}
                  </li>
                ))}
              </ul>
            </div>
          </SectionBand>

          <SectionBand
            id="equipo"
            eyebrow="Talento humano"
            title="Nuestro equipo"
            subtitle="Profesores, profesionales e investigadores colaboradores de la Universidad de Pamplona."
            color="#f99d0a"
          >
            <div className="team-grid">
              {TEAM_MEMBERS.map((member) => (
                <article key={member.name} className="team-card" style={{ '--tc': member.color }}>
                  <div className="avatar" aria-hidden="true">
                    {member.initials}
                  </div>
                  <div>
                    <h3>{member.name}</h3>
                    <p>{member.role}</p>
                  </div>
                </article>
              ))}

              <article className="team-card team-extended" style={{ '--tc': '#ec2fa6' }}>
                <div>
                  <span className="hc-label">Equipo extendido</span>
                  <h3>Investigadores colaboradores</h3>
                  <div className="ext-list">
                    {EXTENDED_TEAM.map((name) => (
                      <span key={name}>{name}</span>
                    ))}
                  </div>
                </div>
              </article>
            </div>
          </SectionBand>

          <SectionBand
            id="impacto"
            eyebrow="Resultados verificados"
            title="Impacto científico y publicaciones"
            subtitle="Producción consolidada en revistas indexadas, eventos internacionales y formación de pregrado y maestría."
            color="#08aaec"
            alt
          >
            <div className="stats-grid stats-3">
              {IMPACT_STATS.map((stat) => (
                <article key={stat.label} className="stat-card" style={{ '--sc': stat.color }}>
                  <Count to={stat.to} />
                  <span>{stat.label}</span>
                  <small>{stat.detail}</small>
                </article>
              ))}
            </div>

            <div className="pub-grid">
              {PUBLICATIONS.map((pub) => (
                <article key={pub.title} className="pub-card" style={{ '--pc': pub.color }}>
                  <span className="pub-badge">{pub.badge}</span>
                  <h3>{pub.title}</h3>
                  <p className="pub-venue">{pub.venue}</p>
                  <p className="pub-authors">{pub.authors}</p>
                </article>
              ))}
            </div>
          </SectionBand>

          <SectionBand
            id="proyectos"
            eyebrow="Casos de éxito"
            title="Proyectos y alianzas"
            subtitle="Investigación aplicada junto a instituciones públicas, universidades y el sector energético."
            color="#a0675f"
          >
            <div className="projects-grid">
              {PROJECTS.map((proj) => (
                <article key={proj.title} className="project-card" style={{ '--prc': proj.color }}>
                  <span className="equip-tag">{proj.tag}</span>
                  <h3>{proj.title}</h3>
                  <p>{proj.desc}</p>
                  {proj.partners && (
                    <div className="partner-chips">
                      {proj.partners.map((p) => (
                        <span key={p}>{p}</span>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </SectionBand>

          <SectionBand
            id="computacional"
            eyebrow="Seminario de Actualización en Física"
            title="Línea computacional"
            subtitle="Métodos computacionales para la caracterización del subsuelo: propagación de ondas y aprendizaje automático en registros de pozo (Dr. Francisco Gamboa Ortega)."
            color="#ec2fa6"
            alt
          >
            <div className="comp-tabs" role="tablist" aria-label="Temas de la línea computacional">
              <button
                type="button"
                role="tab"
                aria-selected={compTab === 'ondas'}
                className={`comp-tab ${compTab === 'ondas' ? 'on' : ''}`}
                onClick={() => setCompTab('ondas')}
              >
                Propagación de ondas (HAFSM 3D)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={compTab === 'ml'}
                className={`comp-tab ${compTab === 'ml' ? 'on' : ''}`}
                onClick={() => setCompTab('ml')}
              >
                Machine Learning en registros de pozo
              </button>
            </div>

            {compTab === 'ondas' ? (
              <div className="comp-panel">
                <div className="flow-strip">
                  <div>
                    <strong>Modelo geológico</strong>
                    <span>el mapa</span>
                  </div>
                  <b aria-hidden="true">→</b>
                  <div>
                    <strong>Simulación de ondas</strong>
                    <span>el motor</span>
                  </div>
                  <b aria-hidden="true">→</b>
                  <div>
                    <strong>Registro sísmico</strong>
                    <span>el dato en superficie</span>
                  </div>
                </div>

                <div className="formula-callout">
                  <div>
                    <span className="hc-label">Ecuación acústica · FDTD</span>
                    <code>∂²p/∂t² = v²∇²p</code>
                    <p>
                      Modelado <strong>dinámico</strong> (onda completa, exacto pero costoso en 3D)
                      frente a <strong>cinemático</strong> (ecuación eikonal, rápido y esencial para
                      tomografía y migración).
                    </p>
                  </div>
                  <div>
                    <span className="hc-label">Algoritmo HAFSM 3D</span>
                    <p>
                      Solución eikonal anisotrópica con <strong>factorización aditiva</strong> para
                      la singularidad de la fuente, esquema <em>upwind</em>, barrido rápido{' '}
                      <em>fast sweeping</em> (Gauss-Seidel en 8 direcciones) y transición automática
                      de primer a segundo orden.
                    </p>
                  </div>
                </div>

                <div className="spec-grid">
                  {WAVE_SPECS.map((sp) => (
                    <article key={sp.label} className="spec-card" style={{ '--spc': sp.color }}>
                      <span className="hc-label">{sp.label}</span>
                      <strong>{sp.value}</strong>
                      <p>{sp.detail}</p>
                    </article>
                  ))}
                </div>
              </div>
            ) : (
              <div className="comp-panel">
                <div className="formula-callout">
                  <div>
                    <span className="hc-label">Tesis PANGEA</span>
                    <p>
                      Los datos 1D de pozos son ligeros, continuos y densos en información, lo que
                      permite iterar masivamente con machine learning. Pilares petrofísicos:{' '}
                      <strong>litología/arcillosidad</strong> (Gamma Ray, SP),{' '}
                      <strong>porosidad</strong> (RHOB, NPHI, sónico) y <strong>saturación</strong>{' '}
                      (resistividad), superando las limitaciones de la ecuación de Archie en
                      reservorios heterogéneos.
                    </p>
                  </div>
                  <div>
                    <span className="hc-label">Algoritmos y visualización 1D → 3D</span>
                    <p>
                      ANN, SVM, Random Forest, AdaBoost, correlación estratigráfica con{' '}
                      <em>Dynamic Time Warping</em> y redes recurrentes, y agrupamiento{' '}
                      <strong>K-Means</strong> para electrofacies. Ecosistema:{' '}
                      <strong>Python, Pandas, PyVista y Paraview</strong>.
                    </p>
                  </div>
                </div>

                <div className="spec-grid">
                  {ML_METRICS.map((m) => (
                    <article key={m.label} className="spec-card" style={{ '--spc': m.color }}>
                      <strong className="metric-big">{m.value}</strong>
                      <span className="hc-label">{m.label}</span>
                      <p>{m.detail}</p>
                    </article>
                  ))}
                </div>
              </div>
            )}
          </SectionBand>

          <SectionBand
            id="equipos"
            eyebrow="Infraestructura y formación"
            title="Equipos de campo y semillero"
            subtitle="Instrumentación sísmica y geoeléctrica para adquisición en terreno, más la oportunidad de la Convocatoria 967 de MinCiencias."
            color="#f47321"
          >
            <div className="equip-grid">
              {EQUIPMENT_CARDS.map((card) => (
                <article key={card.title} className="equip-card" style={{ '--ec': card.color }}>
                  <span className="equip-tag">{card.tag}</span>
                  <h3>{card.title}</h3>
                  <p>{card.summary}</p>
                  <ul>
                    {card.specs.map((spec) => (
                      <li key={spec}>{spec}</li>
                    ))}
                  </ul>
                  {card.cta && (
                    <a href={card.cta.href} className="equip-cta">
                      {card.cta.label} →
                    </a>
                  )}
                </article>
              ))}
            </div>

            <div className="guide-wrap">
              <h3>Guía rápida de selección geofísica</h3>
              <div className="table-scroll">
                <table className="guide-table">
                  <thead>
                    <tr>
                      <th>Objetivo de estudio</th>
                      <th>Geoeléctrica (GeoAmp303)</th>
                      <th>Sísmica (SeismeX24)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SELECTION_GUIDE.map((row) => (
                      <tr key={row.target}>
                        <td>{row.target}</td>
                        <td>{row.electric}</td>
                        <td>{row.seismic}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </SectionBand>

          <SectionBand
            id="noticias"
            eyebrow="Actualidad y aula"
            title="Noticias, comunicados y tareas"
            subtitle="Publicaciones, tareas y novedades del grupo."
            color="#08aaec"
            alt
          >
            <NewsSection N={N} showLogin={showLogin} setShowLogin={setShowLogin} />
          </SectionBand>
        </main>

        <div className="footer-waves">
          <Waves variant="divider" />
        </div>

        <footer className="site-footer">
          <div className="container footer-grid">
            <div>
              <strong className="footer-brand">PANGEA</strong>
              <p className="footer-quote">
                “La geofísica no solo revela lo que está oculto bajo la superficie, sino que impulsa
                el conocimiento hacia nuevas fronteras del entendimiento del planeta.”
              </p>
              <p className="footer-tagline">
                Explorar, modelar e innovar: el futuro de la geofísica está en sus manos.
              </p>
            </div>
            <div>
              <h4>Explorar</h4>
              <div className="footer-links">
                {NAV.map((item) => (
                  <a key={item.id} href={`#${item.id}`}>
                    {item.label}
                  </a>
                ))}
              </div>
            </div>
            <div>
              <h4>Contacto y gestión</h4>
              <p>Universidad de Pamplona · Norte de Santander, Colombia</p>
              <p>
                <a href="mailto:pangeaunipamplona@gmail.com">pangeaunipamplona@gmail.com</a>
              </p>
              <p>Reunión del Semillero: martes 2:00 p.m., salón PT 103.</p>
              <button type="button" className="footer-access" onClick={openTeacherAccess}>
                {N.admin ? 'Panel docente activo' : 'Acceso docente'}
              </button>
            </div>
          </div>
          <div className="container footer-bottom">
            <span>© {CURRENT_YEAR} Grupo PANGEA · Universidad de Pamplona</span>
          </div>
        </footer>
      </div>
    </>
  )
}
