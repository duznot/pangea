// Paleta oficial inspirada en el logotipo de PANGEA
export const PANGEA_COLORS = [
  '#ec2fa6', // Magenta (P)
  '#f47321', // Naranja (a, e)
  '#8dd100', // Verde lima (n)
  '#f99d0a', // Ámbar (g)
  '#08aaec', // Cian / Azul Pangea (a + continente)
  '#a0675f', // Tierra / Marrón (borde y subtítulo)
]

// Temas de color accesibles para las tarjetas de noticias (varían aleatoriamente)
export const NEWS_THEMES = [
  { id: 'magenta', name: 'Magenta',    accent: '#ec2fa6', bg: '#fff0f9', ink: '#8f1160', soft: '#fcd9ee' },
  { id: 'naranja', name: 'Naranja',    accent: '#f47321', bg: '#fff4ec', ink: '#9a3c05', soft: '#ffe0cc' },
  { id: 'lima',    name: 'Verde lima', accent: '#8dd100', bg: '#f4fbe5', ink: '#3d6100', soft: '#dff4b0' },
  { id: 'ambar',   name: 'Ámbar',      accent: '#f99d0a', bg: '#fff8e8', ink: '#8a5000', soft: '#ffe6b5' },
  { id: 'cian',    name: 'Azul cian',  accent: '#08aaec', bg: '#edf9ff', ink: '#005c84', soft: '#c7ecfd' },
  { id: 'tierra',  name: 'Tierra',     accent: '#a0675f', bg: '#f8f2f1', ink: '#5e3630', soft: '#e8d7d4' },
]

export function getNewsTheme(themeId) {
  return NEWS_THEMES.find((t) => t.id === themeId) || NEWS_THEMES[0]
}

export function pickRandomThemeId(excludeId) {
  const pool = excludeId ? NEWS_THEMES.filter((t) => t.id !== excludeId) : NEWS_THEMES
  return pool[Math.floor(Math.random() * pool.length)].id
}

export const NEWS_CATEGORIES = [
  'Comunicado',
  'Tarea',
  'Semillero',
  'Evento',
  'Investigación',
  'Publicación',
  'Convocatoria',
  'Bienvenida',
]

export const NAV = [
  { id: 'inicio',        label: 'Inicio',        color: '#ec2fa6' },
  { id: 'grupo',         label: 'El grupo',      color: '#f47321' },
  { id: 'lineas',        label: 'Líneas',        color: '#8dd100' },
  { id: 'equipo',        label: 'Equipo',        color: '#f99d0a' },
  { id: 'impacto',       label: 'Impacto',       color: '#08aaec' },
  { id: 'proyectos',     label: 'Proyectos',     color: '#a0675f' },
  { id: 'computacional', label: 'Computacional', color: '#ec2fa6' },
  { id: 'equipos',       label: 'Equipos',       color: '#f47321' },
  { id: 'noticias',      label: 'Noticias',      color: '#08aaec' },
]

export const GROUP_HIGHLIGHTS = [
  { label: 'Fundación', value: '2003', detail: 'Más de 20 años de trayectoria científica', color: '#f47321' },
  { label: 'Reconocimiento', value: 'Cat. C', detail: 'Sello MinCiencias vigente', color: '#8dd100' },
  { label: 'Institución', value: 'Unipamplona', detail: 'Norte de Santander, Colombia', color: '#08aaec' },
  { label: 'Infraestructura', value: 'Litoteca', detail: 'Litoteca Departamental y laboratorios especializados', color: '#a0675f' },
]

export const RESEARCH_LINES = [
  { name: 'Geofísica aplicada', color: '#08aaec' },
  { name: 'Geología estructural y tectónica', color: '#f47321' },
  { name: 'Procesamiento sísmico', color: '#ec2fa6' },
  { name: 'Métodos potenciales', color: '#f99d0a' },
  { name: 'Petrología de complejos cristalinos', color: '#a0675f' },
  { name: 'Geotecnia y riesgos geológicos', color: '#8dd100' },
  { name: 'Sistemas de Información Geográfica (SIG)', color: '#08aaec' },
  { name: 'Teledetección', color: '#f47321' },
]

export const CORE_AXES = [
  {
    num: '01',
    title: 'Geofísica aplicada a problemas geológicos',
    desc: 'Mapeo de estructuras subterráneas con métodos eléctricos, magnéticos y sísmicos.',
    color: '#08aaec',
  },
  {
    num: '02',
    title: 'Petrología de complejos cristalinos',
    desc: 'Evolución tectónica y caracterización de rocas ígneas y metamórficas.',
    color: '#a0675f',
  },
  {
    num: '03',
    title: 'Geotecnia, erosión y remoción en masa',
    desc: 'Estabilidad de taludes y mitigación de riesgos geomorfológicos.',
    color: '#8dd100',
  },
  {
    num: '04',
    title: 'Algoritmos numéricos e Inteligencia Artificial',
    desc: 'Modelos matemáticos y machine learning para procesar datos geocientíficos.',
    color: '#ec2fa6',
  },
]

export const TEAM_MEMBERS = [
  { name: 'Prof. Francisco Gamboa Ortega', role: 'Director · Física computacional', initials: 'FG', color: '#ec2fa6' },
  { name: 'Prof. Oscar M. Castellanos', role: 'Petrología', initials: 'OC', color: '#a0675f' },
  { name: 'Prof. Jesús R. Delgado', role: 'Geotecnia', initials: 'JD', color: '#8dd100' },
  { name: 'Janer R. Cantillo', role: 'Profesional · SIG y teledetección', initials: 'JC', color: '#08aaec' },
  { name: 'Prof. Francisco H. Cabrera', role: 'Jubilado · Sismología', initials: 'FC', color: '#f99d0a' },
]

export const EXTENDED_TEAM = [
  'Rómulo Sandoval',
  'Eliecer Uribe',
  'Tatiana Espinosa',
  'César Cardona',
]

export const IMPACT_STATS = [
  { to: 30, label: 'Artículos en revistas indexadas', detail: 'Producción científica verificada', color: '#08aaec' },
  { to: 36, label: 'Trabajos y ponencias internacionales', detail: 'Eventos científicos', color: '#ec2fa6' },
  { to: 22, label: 'Tesis dirigidas consolidadas', detail: '15 de pregrado (4 en Física) · 7 de maestría (2 en Física)', color: '#8dd100' },
]

export const PUBLICATIONS = [
  {
    badge: 'Revista Q1 · 2025',
    title: 'New traveltime approximations for VTI media and estimation of the Thomsen parameters',
    venue: 'Journal of Applied Geophysics 235 (2025) 105654',
    authors: 'Francisco Gamboa Ortega, Amin Bassrei, Francisco Cabrera Zambrano.',
    color: '#08aaec',
  },
  {
    badge: 'En preparación · BISTUA',
    title: 'High-Accuracy Numerical Solution of the 3D Anisotropic Eikonal Equation for VTI and TTI Media',
    venue: 'Facultad de Ciencias Básicas, Universidad de Pamplona',
    authors: 'Francisco Gamboa Ortega y Jonathas da Silva Maciel (Universidad SENAI CIMATEC, Brasil).',
    color: '#ec2fa6',
  },
  {
    badge: 'Evento internacional',
    title: 'Segmentación guiada por datos reales: rendimiento del modelo gaussiana frente al método de los vecinos más cercanos (GMM vs k-NN)',
    venue: '5ª Semana de la Geofísica (FIEB, REPSOL, ANH)',
    authors: 'José González, Jonathas da Silva y Soares (SENAI-CIMATEC, UIS).',
    color: '#f47321',
  },
  {
    badge: 'Cuenca del Paraná · REPSOL-SIREN',
    title: 'Modelado predictivo en 4 pozos públicos (CPRM/ANP)',
    venue: 'RMSE ~0,505, 0,504 y 0,433 (R² ≈ 0,927, 0,927 y 0,946)',
    authors: 'Francisco Gamboa Ortega, José Luis González Tolosa y Jonathas da Silva Maciel. El aprendizaje automático mostró mayor potencial predictivo, aunque exige más datos y rigor de validación.',
    color: '#8dd100',
  },
]

export const PROJECTS = [
  {
    tag: 'HPC',
    title: 'Supercomputación en geofísica',
    desc: 'Migración sísmica preapilada en profundidad en entornos de cómputo de alto rendimiento (HPC).',
    color: '#08aaec',
  },
  {
    tag: 'Gestión del riesgo',
    title: 'Amenaza por movimientos en masa',
    desc: 'Zonificación de amenaza por movimientos en masa, en colaboración con el Instituto Geográfico Agustín Codazzi (IGAC).',
    color: '#8dd100',
  },
  {
    tag: 'Recursos estratégicos',
    title: 'Acuífero transfronterizo Cúcuta – San Antonio',
    desc: 'Evaluación integral de un recurso hídrico estratégico para la frontera colombo-venezolana.',
    color: '#f99d0a',
  },
  {
    tag: 'Proyecto actual',
    title: 'Modelo sismotectónico del Valle Medio del Magdalena',
    desc: 'Insumo para modelos de exploración de hidrocarburos.',
    partners: [
      'Univalle (GEORIESGO)',
      'UIS (GBA y CPS)',
      'Unipamplona (PANGEA y CICOM)',
      'GEOFING',
      'Asociación Colombiana de Geólogos y Geofísicos del Petróleo',
    ],
    color: '#ec2fa6',
  },
]

export const WAVE_SPECS = [
  {
    label: 'Tensor elástico C_ijkl',
    value: '81 → 21 → 9 → 5 → 2',
    detail: 'Notación de Voigt: general (21), ortorrómbico (9), VTI (5), isótropo / Lamé (2).',
    color: '#ec2fa6',
  },
  {
    label: 'Validación numérica',
    value: 't = 364,22 ms',
    detail: 'Error de fase virtualmente nulo en medios homogéneos isótropos (v = 2000 m/s), VTI (v = 2500 m/s, ε = 0,1, δ = 0,06) y TTI 45° (v = 3 km/s, ε = 0,1, δ = 0,03).',
    color: '#08aaec',
  },
  {
    label: 'Prueba de estrés 3D',
    value: '801 × 801 × 187',
    detail: 'Modelo SEG/EAGE Overthrust 3D VTI (espaciado 25 m, ondícula Ricker de 35 Hz). Mantiene coherencia global; ligeras pérdidas en zonas planas con falla abrupta y fuerte anisotropía.',
    color: '#f47321',
  },
]

export const ML_METRICS = [
  {
    value: '77,62 %',
    label: 'Random Forest estándar',
    detail: 'Cuenca de Browse (Australia, campos Poseidon y Crown, 5 pozos) en prueba ciega.',
    color: '#a0675f',
  },
  {
    value: '97,03 %',
    label: 'Random Forest + AdaBoost',
    detail: 'Mejora sustancial de precisión en prueba ciega sobre los mismos 5 pozos.',
    color: '#8dd100',
  },
  {
    value: '98,54 %',
    label: 'Pozo sintético Proteus-1',
    detail: 'Reconstrucción de la curva acústica faltante con Gamma Ray, resistividad, neutrón y densidad de 4 pozos vecinos.',
    color: '#08aaec',
  },
]

export const EQUIPMENT_CARDS = [
  {
    tag: 'Sísmica · Geometrics Geode',
    title: 'SeismeX24',
    color: '#08aaec',
    summary: 'Sismógrafo de 24 canales de registro simultáneo para vibraciones naturales (ruido ambiental) o artificiales (fuentes activas).',
    specs: [
      'Refracción sísmica (perfiles 2D de onda P)',
      'Reflexión sísmica somera',
      'ReMi (microtremores, 1D pasivo)',
      'MASW (rigidez y onda S)',
      'Downhole (velocidades estratigráficas en pozos)',
    ],
  },
  {
    tag: 'Geoeléctrica · Adquisición automática',
    title: 'GeoAmp303',
    color: '#f47321',
    summary: 'Equipo de resistividad DC automatizada para caracterización eléctrica del subsuelo.',
    specs: [
      'SEV 1D con arreglos Wenner',
      'SEV 1D con arreglos Schlumberger',
      'Tomografía eléctrica 2D (ERT) · Wenner',
      'Tomografía eléctrica 2D (ERT) · dipolo-dipolo',
    ],
  },
  {
    tag: 'Convocatoria 967 · MinCiencias',
    title: 'Semillero PANGEA',
    color: '#8dd100',
    summary: 'Transición Energética y almacenamiento geológico de CO₂ (oportunidad de financiación e investigación).',
    specs: [
      'Jóvenes menores de 28 años (al 31 dic 2025)',
      'Pregrado desde 4.º semestre o próximos a trabajo de grado',
      'Profesionales en geociencias, petróleos, física o afines',
      'Reunión: martes 2:00 p.m., salón PT 103',
    ],
    cta: {
      label: 'Enviar carta de motivación',
      href: 'mailto:pangeaunipamplona@gmail.com?subject=Carta%20de%20motivaci%C3%B3n%20-%20Semillero%20PANGEA',
    },
  },
]

export const SELECTION_GUIDE = [
  { target: 'Aguas subterráneas', electric: 'Primaria', seismic: 'Secundaria' },
  { target: 'Plumas de contaminación', electric: 'Solo eléctrica', seismic: '—' },
  { target: 'Cavernas y oquedades', electric: 'Fuerte', seismic: 'Fuerte' },
  { target: 'Estudios geotécnicos (rigidez / velocidad)', electric: '—', seismic: 'Solo sísmica' },
  { target: 'Identificación de sedimentos y rocas', electric: 'Excelente', seismic: 'Excelente' },
]

export const SEED_NEWS = [
  {
    id: 'seed-1',
    d: '2025',
    cat: 'Publicación',
    theme: 'cian',
    t: 'Artículo publicado en revista Q1: Journal of Applied Geophysics',
    x: '"New traveltime approximations for VTI media and estimation of the Thomsen parameters", publicado en Journal of Applied Geophysics 235 (2025) 105654.\n\nAutores: Francisco Gamboa Ortega, Amin Bassrei y Francisco Cabrera Zambrano.',
    img: '',
    imgAlt: '',
  },
  {
    id: 'seed-2',
    d: 'Convocatoria 967',
    cat: 'Semillero',
    theme: 'magenta',
    t: 'Semillero PANGEA · Transición Energética y CO₂',
    x: 'Reuniones los martes a las 2:00 p.m. en el salón PT 103.\n\nPerfiles: jóvenes menores de 28 años (al 31 dic 2025), estudiantes de pregrado desde 4.º semestre o próximos a trabajo de grado, y profesionales en geociencias, petróleos, física o afines. Envía tu carta de motivación a pangeaunipamplona@gmail.com.',
    img: '',
    imgAlt: '',
  },
]
