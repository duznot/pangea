import { useEffect, useRef } from 'react'
import { PANGEA_COLORS } from '../data/pangea'

export default function Waves({ variant = 'hero' }) {
  const ref = useRef(null)
  const boost = useRef(1)
  const pointerX = useRef(0.5)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    let t = 0
    let rafId = 0

    const isDivider = variant === 'divider'

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      return { w, h }
    }

    const draw = () => {
      const { w, h } = resize()
      ctx.clearRect(0, 0, w, h)

      const centerY = h * (isDivider ? 0.52 : 0.56)
      const pulseCenter = pointerX.current * w
      const step = 3

      PANGEA_COLORS.forEach((col, k) => {
        ctx.beginPath()
        ctx.strokeStyle = col
        ctx.lineWidth = isDivider ? 1.8 : k === 0 || k === 4 ? 2.6 : 2.1
        ctx.globalAlpha = isDivider ? 0.65 : k === 5 ? 0.42 : 0.78

        const baseAmp = isDivider ? 8 + k * 2.2 : 12 + k * 4.5
        const freq = isDivider ? 0.016 + k * 0.002 : 0.009 + k * 0.0018
        const phase = t * (isDivider ? 0.9 : 1.05) + k * 0.95

        for (let i = 0; i <= w; i += step) {
          // Envolvente sísmica suave que concentra el pulso y evita cortes bruscos en los bordes
          const edgeFade = Math.sin((i / Math.max(w, 1)) * Math.PI)
          const dx = (i - pulseCenter) / Math.max(w * 0.22, 120)
          const packet = 0.55 + Math.exp(-dx * dx * 1.35) * (isDivider ? 0.75 : 1.15)
          const carrier =
            Math.sin(i * freq + phase) * 0.68 +
            Math.sin(i * freq * 2.15 - phase * 0.7) * 0.32
          const y = centerY + carrier * baseAmp * boost.current * packet * (0.35 + edgeFade * 0.65)
          if (i === 0) ctx.moveTo(i, y)
          else ctx.lineTo(i, y)
        }
        ctx.stroke()
      })

      ctx.globalAlpha = 1
      t += isDivider ? 0.015 : 0.018
      boost.current += (1 - boost.current) * 0.045

      if (!reduced) rafId = requestAnimationFrame(draw)
    }

    draw()
    const onResize = () => {
      if (reduced) draw()
    }
    window.addEventListener('resize', onResize, { passive: true })
    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onResize)
    }
  }, [variant])

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width > 0) {
      pointerX.current = (e.clientX - rect.left) / rect.width
    }
    boost.current = variant === 'divider' ? 1.4 : 1.55
  }

  return (
    <div
      className={`waves-wrap waves-${variant}`}
      onPointerMove={handleMove}
      onPointerLeave={() => {
        pointerX.current = 0.5
      }}
      aria-hidden="true"
    >
      <canvas ref={ref} className="waves-canvas" />
    </div>
  )
}
