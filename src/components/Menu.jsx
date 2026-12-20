import { NAV } from '../data/pangea'

const LOGO_URL = `${import.meta.env.BASE_URL}logo_pangea.png`
const ALT = 'PANGEA, Grupo de Investigación en Geología y Geofísica'

export default function Menu({ active, open, setOpen, isAdmin, onOpenAccess }) {
  const activeIndex = Math.max(0, NAV.findIndex((n) => n.id === active))
  const activeColor = NAV[activeIndex]?.color || '#ec2fa6'

  return (
    <>
      <div
        className={`scrim ${open ? 'on' : ''}`}
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />
      <aside id="menu" className={open ? 'open' : ''} aria-label="Menú principal">
        <div className="aside-top">
          <a href="#inicio" className="aside-logo" onClick={() => setOpen(false)}>
            <img src={LOGO_URL} alt={ALT} />
          </a>
        </div>

        <nav style={{ '--i': activeIndex, '--c': activeColor }} aria-label="Secciones">
          <span className="mk" aria-hidden="true" />
          {NAV.map((item) => {
            const isActive = item.id === active
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                style={{ '--c': item.color }}
                className={isActive ? 'on' : ''}
                aria-current={isActive ? 'true' : undefined}
                onClick={() => setOpen(false)}
              >
                <span className="nav-dot" aria-hidden="true" />
                {item.label}
              </a>
            )
          })}
        </nav>

        <div className="aside-foot">
          <button
            type="button"
            className={`aside-access ${isAdmin ? 'active' : ''}`}
            onClick={(e) => {
              setOpen(false)
              onOpenAccess(e)
            }}
          >
            <span className="access-dot" aria-hidden="true" />
            {isAdmin ? 'Modo docente activo' : 'Acceso docente'}
          </button>
          <a href="mailto:pangeaunipamplona@gmail.com" className="aside-mail">
            pangeaunipamplona@gmail.com
          </a>
        </div>
      </aside>
    </>
  )
}
