import { z } from 'zod'

/**
 * Small maths drawings for tankekort and visual task sheets: a fraction as a pie, a box with
 * measures, an angle, … The AI only chooses the kind and the numbers; the drawing is made here, so
 * it is always exact. Drawings are lists of SVG paths and texts in a W×H box, so the same drawing
 * is shown on screen (<svg>) and in the PDF (pdf-lib drawSvgPath / drawText).
 */
export const VISUAL_KINDS = [
  'none',
  'fraction-circle',
  'fraction-bar',
  'percent-grid',
  'number-line',
  'angle',
  'cube',
  'cuboid',
  'cylinder',
  'rect-grid',
  'right-triangle',
  'circle',
  'bar-chart',
  'line-graph',
] as const
export type VisualKind = (typeof VISUAL_KINDS)[number]

export const visualSchema = z.object({
  kind: z.enum(VISUAL_KINDS),
  a: z.number(),
  b: z.number(),
  c: z.number(),
  values: z.array(z.number()).max(8),
  labels: z.array(z.string().max(14)).max(8),
})
export type Visual = z.infer<typeof visualSchema>
export const NO_VISUAL: Visual = { kind: 'none', a: 0, b: 0, c: 0, values: [], labels: [] }

/** What each kind means, for the prompt. */
export const VISUAL_GUIDE = `- "none": ingen tegning.
- "fraction-circle": brøk som lagkage; a = tæller, b = nævner (b 2–12, 0 ≤ a ≤ b).
- "fraction-bar": brøk som stang delt i b lige store dele, a farvede (b 2–12).
- "percent-grid": 10×10-net med a procent farvet (0–100).
- "number-line": tallinje fra a til b; "values" = tal, der markeres (højst 5); "labels" = valgfri tekster til dem.
- "angle": vinkel på a grader (1–359).
- "cube": terning med sidelængde a; "labels"[0] = enhed (fx "cm").
- "cuboid": kasse med længde a, bredde b, højde c; "labels"[0] = enhed.
- "cylinder": cylinder med radius a og højde b; "labels"[0] = enhed.
- "rect-grid": rektangel på a × b tern (hele tal 1–12), fx til areal eller 3^2.
- "right-triangle": retvinklet trekant med kateter a og b; "labels" = [katete a, katete b, hypotenuse], fx ["3 cm", "4 cm", "5 cm"] eller ["a", "b", "c"].
- "circle": cirkel med radius a; "labels"[0] = enhed.
- "bar-chart": søjlediagram; "values" = højder (2–6 søjler), "labels" = navne.
- "line-graph": ret linje y = a·x + b i et lille koordinatsystem.
Brug a = b = c = 0 og tomme lister for det, en tegning ikke bruger.`

/** Colours of the numbered boxes in the mind-map layout (screen and PDF). */
export const MM_COLORS = ['#2f6fb3', '#d97a16', '#2f8a52', '#7a4fc0', '#c2413a', '#1f8f8c', '#b0721c', '#4a5fcf']

export type VPrim =
  | { k: 'path'; d: string; fill?: string; stroke?: string; w?: number; dash?: boolean }
  | { k: 'text'; x: number; y: number; s: string; size: number; anchor?: 'start' | 'middle' | 'end'; bold?: boolean; fill?: string }

export const VC = {
  ink: '#1e2b3a',
  soft: '#6b7785',
  line: '#c7ccd3',
  fill: '#f6b44b',
  fill2: '#8ec5ff',
  fill3: '#9bd6a6',
  pale: '#fdf3e2',
  paleBlue: '#e8f2fd',
}

const n = (x: number) => Math.round(x * 100) / 100
const fmt = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',').replace('-', '−')
const rect = (x: number, y: number, w: number, h: number) => `M${n(x)} ${n(y)} h${n(w)} v${n(h)} h${n(-w)} Z`
const poly = (pts: [number, number][], close = true) => `M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join(' L')}${close ? ' Z' : ''}`
const circlePath = (cx: number, cy: number, r: number) => `M${n(cx - r)} ${n(cy)} A${n(r)} ${n(r)} 0 1 0 ${n(cx + r)} ${n(cy)} A${n(r)} ${n(r)} 0 1 0 ${n(cx - r)} ${n(cy)} Z`
const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M${n(cx - rx)} ${n(cy)} A${n(rx)} ${n(ry)} 0 1 0 ${n(cx + rx)} ${n(cy)} A${n(rx)} ${n(ry)} 0 1 0 ${n(cx - rx)} ${n(cy)} Z`
const pt = (cx: number, cy: number, r: number, deg: number): [number, number] => [cx + r * Math.cos(((deg - 90) * Math.PI) / 180), cy + r * Math.sin(((deg - 90) * Math.PI) / 180)]
const T = (x: number, y: number, s: string, size = 9, anchor: 'start' | 'middle' | 'end' = 'middle', bold = false, fill = VC.ink): VPrim => ({
  k: 'text',
  x: n(x),
  y: n(y),
  s,
  size,
  anchor,
  bold,
  fill,
})
const unit = (v: Visual) => (v.labels[0] ? ` ${v.labels[0]}` : '')

/** Problems with the numbers the AI chose (an empty list means the drawing can be made). */
export function visualProblems(v: Visual): string[] {
  const p: string[] = []
  const int = (x: number) => Number.isInteger(x)
  switch (v.kind) {
    case 'fraction-circle':
    case 'fraction-bar':
      if (!int(v.a) || !int(v.b) || v.b < 2 || v.b > 12 || v.a < 0 || v.a > v.b) p.push('brøken skal have nævner 2–12 og tæller mellem 0 og nævneren')
      break
    case 'percent-grid':
      if (v.a < 0 || v.a > 100) p.push('procenten skal være mellem 0 og 100')
      break
    case 'number-line':
      if (!(v.b > v.a)) p.push('tallinjen skal gå fra et mindre til et større tal')
      if (v.values.some((x) => x < v.a || x > v.b)) p.push('de markerede tal skal ligge på tallinjen')
      break
    case 'angle':
      if (!(v.a > 0 && v.a < 360)) p.push('vinklen skal være mellem 0 og 360 grader')
      break
    case 'cube':
    case 'circle':
      if (!(v.a > 0)) p.push('målet skal være større end 0')
      break
    case 'cuboid':
      if (!(v.a > 0 && v.b > 0 && v.c > 0)) p.push('kassens mål skal være større end 0')
      break
    case 'cylinder':
      if (!(v.a > 0 && v.b > 0)) p.push('cylinderens mål skal være større end 0')
      break
    case 'rect-grid':
      if (!int(v.a) || !int(v.b) || v.a < 1 || v.b < 1 || v.a > 12 || v.b > 12) p.push('rektanglet skal være 1–12 tern på hver led')
      break
    case 'right-triangle':
      if (!(v.a > 0 && v.b > 0)) p.push('kateterne skal være større end 0')
      break
    case 'bar-chart':
      if (v.values.length < 2 || v.values.length > 6 || v.values.some((x) => x < 0)) p.push('søjlediagrammet skal have 2–6 søjler med tal på 0 eller mere')
      break
  }
  return p.map((x) => `Tegningen (${v.kind}): ${x}.`)
}

/** The drawing as paths and texts inside a W×H box, or null for none or bad numbers. */
export function visualPrims(v: Visual | undefined | null, W = 130, H = 80): VPrim[] | null {
  if (!v || v.kind === 'none' || visualProblems(v).length) return null
  const out: VPrim[] = []
  const cx = W / 2
  const cy = H / 2
  switch (v.kind) {
    case 'fraction-circle': {
      const r = Math.min(H / 2 - 4, W / 2 - 4)
      for (let i = 0; i < v.b; i++) {
        const a0 = (i * 360) / v.b
        const a1 = ((i + 1) * 360) / v.b
        const [x0, y0] = pt(cx, cy, r, a0)
        const [x1, y1] = pt(cx, cy, r, a1)
        out.push({ k: 'path', d: `M${n(cx)} ${n(cy)} L${n(x0)} ${n(y0)} A${n(r)} ${n(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${n(x1)} ${n(y1)} Z`, fill: i < v.a ? VC.fill : '#fff', stroke: VC.ink, w: 1 })
      }
      break
    }
    case 'fraction-bar': {
      const bw = W - 10
      const bh = Math.min(26, H - 22)
      const x0 = 5
      const y0 = cy - bh / 2 - 6
      for (let i = 0; i < v.b; i++) out.push({ k: 'path', d: rect(x0 + (i * bw) / v.b, y0, bw / v.b, bh), fill: i < v.a ? VC.fill2 : '#fff', stroke: VC.ink, w: 1 })
      out.push(T(cx, y0 + bh + 14, `${v.a} af ${v.b} dele`, 8.5, 'middle', false, VC.soft))
      break
    }
    case 'percent-grid': {
      const s = Math.min(H - 6, W - 6)
      const c = s / 10
      const x0 = cx - s / 2
      const y0 = cy - s / 2
      const filled = Math.round(v.a)
      for (let i = 0; i < 100; i++) {
        const col = i % 10
        const row = Math.floor(i / 10)
        out.push({ k: 'path', d: rect(x0 + col * c, y0 + row * c, c, c), fill: i < filled ? VC.fill3 : '#fff', stroke: VC.line, w: 0.4 })
      }
      out.push({ k: 'path', d: rect(x0, y0, s, s), stroke: VC.ink, w: 1 })
      break
    }
    case 'number-line': {
      const x0 = 8
      const x1 = W - 8
      const y = cy + 2
      const X = (t: number) => x0 + ((t - v.a) / (v.b - v.a)) * (x1 - x0)
      out.push({ k: 'path', d: `M${x0 - 4} ${y} L${x1 + 4} ${y}`, stroke: VC.ink, w: 1.2 })
      out.push({ k: 'path', d: `M${x1 + 4} ${y} l-5 -3 l0 6 Z`, fill: VC.ink })
      const step = niceStep(v.b - v.a)
      for (let t = Math.ceil(v.a / step) * step; t <= v.b + 1e-9; t += step) {
        out.push({ k: 'path', d: `M${n(X(t))} ${y - 4} L${n(X(t))} ${y + 4}`, stroke: VC.ink, w: 1 })
        out.push(T(X(t), y + 15, fmt(t), 8))
      }
      v.values.slice(0, 5).forEach((t, i) => {
        out.push({ k: 'path', d: circlePath(X(t), y, 3.6), fill: i === 0 ? VC.fill : VC.fill2, stroke: VC.ink, w: 0.8 })
        if (v.labels[i]) out.push(T(X(t), y - 9, v.labels[i], 8.5, 'middle', true))
      })
      break
    }
    case 'angle': {
      const vx = W * 0.3
      const vy = H - 10
      const len = Math.min(W * 0.62, H * 1.1)
      const rad = (v.a * Math.PI) / 180
      const ex = vx + len * Math.cos(rad)
      const ey = vy - len * Math.sin(rad)
      const scale = v.a > 90 ? 0.75 : 1
      const ar = 16
      out.push({ k: 'path', d: `M${n(vx + len * scale)} ${n(vy)} L${n(vx)} ${n(vy)} L${n(vx + (ex - vx) * scale)} ${n(vy + (ey - vy) * scale)}`, stroke: VC.ink, w: 1.6 })
      if (v.a === 90) out.push({ k: 'path', d: rect(vx, vy - 9, 9, 9), stroke: VC.ink, w: 1 })
      else
        out.push({
          k: 'path',
          d: `M${n(vx + ar)} ${n(vy)} A${ar} ${ar} 0 ${v.a > 180 ? 1 : 0} 0 ${n(vx + ar * Math.cos(rad))} ${n(vy - ar * Math.sin(rad))}`,
          stroke: VC.fill,
          w: 2.2,
        })
      out.push(T(vx + 26 * Math.cos(rad / 2) + 4, vy - 26 * Math.sin(rad / 2), `${fmt(v.a)}°`, 9, 'start', true))
      break
    }
    case 'cube':
    case 'cuboid': {
      const [l, b, h] = v.kind === 'cube' ? [v.a, v.a, v.a] : [v.a, v.b, v.c]
      const dx = 0.5
      const dy = 0.35
      const sc = Math.min((W - 58) / (l + b * dx), (H - 22) / (h + b * dy))
      const fw = l * sc
      const fh = h * sc
      const ox = b * dx * sc
      const oy = b * dy * sc
      const x0 = (W - fw - ox) / 2 + 10
      const y0 = (H - fh - oy) / 2 + oy
      out.push({ k: 'path', d: poly([[x0, y0], [x0 + ox, y0 - oy], [x0 + ox + fw, y0 - oy], [x0 + fw, y0]]), fill: VC.paleBlue, stroke: VC.ink, w: 1 })
      out.push({ k: 'path', d: poly([[x0 + fw, y0], [x0 + fw + ox, y0 - oy], [x0 + fw + ox, y0 - oy + fh], [x0 + fw, y0 + fh]]), fill: VC.fill2, stroke: VC.ink, w: 1 })
      out.push({ k: 'path', d: rect(x0, y0, fw, fh), fill: '#cfe6ff', stroke: VC.ink, w: 1.2 })
      out.push(T(x0 + fw / 2, y0 + fh + 10, `${fmt(l)}${unit(v)}`, 8))
      out.push(T(x0 - 3, y0 + fh / 2 + 3, `${fmt(h)}${unit(v)}`, 8, 'end'))
      if (v.kind === 'cuboid') out.push(T(x0 + fw + ox / 2 + 4, y0 + fh - oy / 2 + 6, `${fmt(b)}${unit(v)}`, 8, 'start'))
      break
    }
    case 'cylinder': {
      const sc = Math.min((W - 90) / (2 * v.a), (H - 20) / (v.b + v.a * 0.6))
      const rx = v.a * sc
      const ry = rx * 0.3
      const h = v.b * sc
      const top = (H - h) / 2
      out.push({ k: 'path', d: `M${n(cx - rx)} ${n(top)} L${n(cx - rx)} ${n(top + h)} A${n(rx)} ${n(ry)} 0 0 0 ${n(cx + rx)} ${n(top + h)} L${n(cx + rx)} ${n(top)}`, fill: VC.paleBlue, stroke: VC.ink, w: 1.2 })
      out.push({ k: 'path', d: ellipse(cx, top, rx, ry), fill: '#cfe6ff', stroke: VC.ink, w: 1.2 })
      out.push({ k: 'path', d: `M${n(cx)} ${n(top)} L${n(cx + rx)} ${n(top)}`, stroke: VC.ink, w: 1, dash: true })
      out.push(T(cx - rx - 4, top + 3, `r = ${fmt(v.a)}${unit(v)}`, 8, 'end'))
      out.push(T(cx + rx + 4, top + h / 2 + 3, `h = ${fmt(v.b)}${unit(v)}`, 8, 'start'))
      break
    }
    case 'rect-grid': {
      const c = Math.min((W - 30) / v.a, (H - 22) / v.b, 14)
      const x0 = (W - v.a * c) / 2
      const y0 = (H - v.b * c) / 2 - 4
      for (let i = 0; i < v.a; i++) for (let j = 0; j < v.b; j++) out.push({ k: 'path', d: rect(x0 + i * c, y0 + j * c, c, c), fill: VC.pale, stroke: VC.fill, w: 0.6 })
      out.push({ k: 'path', d: rect(x0, y0, v.a * c, v.b * c), stroke: VC.ink, w: 1.2 })
      out.push(T(x0 + (v.a * c) / 2, y0 + v.b * c + 11, `${v.a}`, 8.5, 'middle', true))
      out.push(T(x0 - 4, y0 + (v.b * c) / 2 + 3, `${v.b}`, 8.5, 'end', true))
      break
    }
    case 'right-triangle': {
      const sc = Math.min((W - 40) / v.a, (H - 22) / v.b)
      const w = v.a * sc
      const h = v.b * sc
      const x0 = (W - w) / 2
      const y0 = (H + h) / 2 - 3
      out.push({ k: 'path', d: poly([[x0, y0], [x0 + w, y0], [x0, y0 - h]]), fill: VC.pale, stroke: VC.ink, w: 1.3 })
      out.push({ k: 'path', d: rect(x0, y0 - 8, 8, 8), stroke: VC.ink, w: 0.9 })
      const [la, lb, lc] = v.labels
      if (la) out.push(T(x0 + w / 2, y0 + 11, la, 8.5))
      if (lb) out.push(T(x0 - 4, y0 - h / 2 + 3, lb, 8.5, 'end'))
      if (lc) out.push(T(x0 + w / 2 + 6, y0 - h / 2 - 2, lc, 8.5, 'start', true))
      break
    }
    case 'circle': {
      const r = Math.min(H / 2 - 6, W / 2 - 6)
      out.push({ k: 'path', d: circlePath(cx, cy, r), fill: VC.paleBlue, stroke: VC.ink, w: 1.3 })
      out.push({ k: 'path', d: `M${n(cx)} ${n(cy)} L${n(cx + r)} ${n(cy)}`, stroke: VC.fill, w: 1.6 })
      out.push({ k: 'path', d: circlePath(cx, cy, 1.8), fill: VC.ink })
      out.push(T(cx + r / 2, cy - 4, `r = ${fmt(v.a)}${unit(v)}`, 8))
      break
    }
    case 'bar-chart': {
      const vals = v.values.slice(0, 6)
      const max = Math.max(...vals, 1)
      const x0 = 14
      const y0 = H - 14
      const bw = (W - x0 - 6) / vals.length
      const colors = [VC.fill, VC.fill2, VC.fill3, '#f4a3a3', '#c7b3f2', '#f7d774']
      out.push({ k: 'path', d: `M${x0} 4 L${x0} ${y0} L${W - 4} ${y0}`, stroke: VC.ink, w: 1 })
      vals.forEach((val, i) => {
        const h = (val / max) * (y0 - 10)
        out.push({ k: 'path', d: rect(x0 + i * bw + bw * 0.18, y0 - h, bw * 0.64, h), fill: colors[i % colors.length], stroke: VC.ink, w: 0.8 })
        if (v.labels[i]) out.push(T(x0 + i * bw + bw / 2, y0 + 10, v.labels[i].slice(0, 6), 7.5))
        out.push(T(x0 + i * bw + bw / 2, y0 - h - 3, fmt(val), 7.5, 'middle', false, VC.soft))
      })
      break
    }
    case 'line-graph': {
      const x0 = 12
      const y0 = H - 14
      const gx = (x: number) => x0 + ((x + 1) / 6) * (W - x0 - 8)
      const yr = [-1, 5].map((x) => v.a * x + v.b)
      const ymin = Math.min(0, ...yr)
      const ymax = Math.max(1, ...yr)
      const gy = (y: number) => y0 - ((y - ymin) / (ymax - ymin)) * (H - 18)
      out.push({ k: 'path', d: `M${x0} ${n(gy(0))} L${W - 4} ${n(gy(0))}`, stroke: VC.ink, w: 0.9 })
      out.push({ k: 'path', d: `M${n(gx(0))} 4 L${n(gx(0))} ${y0}`, stroke: VC.ink, w: 0.9 })
      out.push({ k: 'path', d: `M${n(gx(-1))} ${n(gy(yr[0]))} L${n(gx(5))} ${n(gy(yr[1]))}`, stroke: '#2f6fb3', w: 1.8 })
      out.push(T(x0 + 4, H - 2, `y = ${fmt(v.a)}x ${v.b < 0 ? '−' : '+'} ${fmt(Math.abs(v.b))}`, 8, 'start', true))
      break
    }
  }
  return out
}

function niceStep(span: number) {
  const raw = span / 6
  const p = 10 ** Math.floor(Math.log10(raw))
  for (const m of [1, 2, 5, 10]) if (raw <= m * p) return m * p
  return 10 * p
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** As an SVG element string (for the screen). */
export function visualSvg(prims: VPrim[], W = 130, H = 80): string {
  const body = prims
    .map((p) =>
      p.k === 'path'
        ? `<path d="${p.d}" fill="${p.fill ?? 'none'}" stroke="${p.stroke ?? 'none'}" stroke-width="${p.w ?? 1}"${p.dash ? ' stroke-dasharray="3 2"' : ''} stroke-linejoin="round" stroke-linecap="round"/>`
        : `<text x="${p.x}" y="${p.y}" font-size="${p.size}" text-anchor="${p.anchor ?? 'middle'}" fill="${p.fill ?? VC.ink}"${p.bold ? ' font-weight="700"' : ''}>${esc(p.s)}</text>`,
    )
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Public Sans, Liberation Sans, Arial, sans-serif">${body}</svg>`
}
