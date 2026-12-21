import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import type { Figure } from '../shared/domain'
import { MM_COLORS, type Visual, visualPrims, visualSvg } from '../shared/visuals'
import { FigureView } from './components'

export interface MindMapBox {
  heading: ReactNode
  body?: ReactNode
  visual?: Visual
  lines?: number
}

/** A small exact drawing (see visuals.ts). */
export function VisualView({ visual, width = 170, height = 100 }: { visual?: Visual; width?: number; height?: number }) {
  const prims = visualPrims(visual, width, height)
  if (!prims) return null
  return <div className="mm-visual" dangerouslySetInnerHTML={{ __html: visualSvg(prims, width, height) }} />
}

/**
 * The "tankekort" layout on screen: title, a banner, the subject in a bubble in the middle and
 * numbered boxes around it, joined to the bubble by coloured lines. Same layout as the PDF.
 */
export function MindMap(props: {
  title: string
  label?: string
  intro?: ReactNode
  introFigure?: Figure | null
  center: string
  centerNote?: string
  boxes: MindMapBox[]
  bottom?: { title: string; color: string; body: ReactNode }[]
  big?: boolean
}) {
  const body = useRef<HTMLDivElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const boxRefs = useRef<(HTMLElement | null)[]>([])
  const [lines, setLines] = useState<{ d: string; color: string; ex: number; ey: number }[]>([])
  const half = Math.ceil(props.boxes.length / 2)

  // draw the lines from the bubble to each box once the layout is known, and again when it changes
  useLayoutEffect(() => {
    const el = body.current
    if (!el) return
    const draw = () => {
      const b = bubble.current?.getBoundingClientRect()
      const o = el.getBoundingClientRect()
      if (!b || getComputedStyle(el).display !== 'grid') return setLines([])
      const cx = b.left + b.width / 2 - o.left
      const cy = b.top + b.height / 2 - o.top
      const rx = b.width / 2
      const ry = b.height / 2
      setLines(
        boxRefs.current.flatMap((box, i) => {
          if (!box) return []
          const r = box.getBoundingClientRect()
          const right = i >= half
          const ex = (right ? r.left : r.right) - o.left
          const ey = r.top - o.top + 22
          const ang = Math.atan2((ey - cy) / ry, (ex - cx) / rx)
          const sx = cx + rx * Math.cos(ang)
          const sy = cy + ry * Math.sin(ang)
          const mx = (sx + ex) / 2
          return [{ d: `M${sx} ${sy} C${mx} ${sy} ${mx} ${ey} ${ex} ${ey}`, color: MM_COLORS[i % MM_COLORS.length], ex, ey }]
        }),
      )
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(el)
    return () => ro.disconnect()
  }, [props.boxes.length, half])

  const box = (b: MindMapBox, i: number) => {
    const color = MM_COLORS[i % MM_COLORS.length]
    return (
      <section key={i} ref={(x) => {
          boxRefs.current[i] = x
        }} className="mm-box" style={{ borderColor: color, ['--c' as string]: color }}>
        <h3>
          <span className="mm-n" style={{ background: color }}>
            {i + 1}
          </span>
          {b.heading}
        </h3>
        {b.body}
        <VisualView visual={b.visual} width={props.big ? 240 : 170} height={props.big ? 140 : 100} />
        {Array.from({ length: b.lines ?? 0 }, (_, k) => (
          <span key={k} className="mm-line" />
        ))}
      </section>
    )
  }

  return (
    <article className={`mm${props.big ? ' big' : ''}`}>
      {props.label && <p className="mm-label">{props.label}</p>}
      <h2 className="mm-title">
        <span>{props.title}</span>
      </h2>
      {(props.intro || props.introFigure) && (
        <div className="mm-intro">
          <div>{props.intro}</div>
          {props.introFigure && <FigureView figure={props.introFigure} maxWidth={props.big ? 420 : 300} maxHeight={props.big ? 240 : 170} />}
        </div>
      )}
      <div className="mm-body" ref={body}>
        <svg className="mm-lines" aria-hidden="true">
          {lines.map((l, i) => (
            <g key={i}>
              <path d={l.d} stroke={l.color} strokeWidth={2.2} fill="none" strokeLinecap="round" />
              <circle cx={l.ex} cy={l.ey} r={3.2} fill={l.color} />
            </g>
          ))}
        </svg>
        <div className="mm-col">{props.boxes.slice(0, half).map((b, i) => box(b, i))}</div>
        <div className="mm-center">
          <div className="mm-bubble" ref={bubble}>
            {props.center}
          </div>
          {props.centerNote && <p className="mm-note">{props.centerNote}</p>}
        </div>
        <div className="mm-col">{props.boxes.slice(half).map((b, i) => box(b, half + i))}</div>
      </div>
      {props.bottom && props.bottom.length > 0 && (
        <div className="mm-bottom">
          {props.bottom.map((p) => (
            <section key={p.title} className="mm-panel" style={{ borderColor: p.color, ['--c' as string]: p.color }}>
              <h3 style={{ color: p.color }}>{p.title}</h3>
              {p.body}
            </section>
          ))}
        </div>
      )}
    </article>
  )
}
