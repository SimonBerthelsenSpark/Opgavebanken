import { copyrightLine, LICENSE_LINE } from './license'
import { sectionRanges } from './exam'
import { planLessons } from './substitute'
import type { Card } from './cards'
import { MM_COLORS, type Visual, visualPrims, type VPrim, VC } from './visuals'
import fontkit from '@pdf-lib/fontkit'
import { degrees, PDFDocument, type PDFFont, type PDFPage, rgb } from 'pdf-lib'
import { estMinutes, pointRows, type SavedSet, type Task, partLabel, taskPoints } from './domain'
export { pointRows } from './domain'
import { layoutFigure } from './figure'
import { levelLabel } from './levels'
import { tokenizeMath } from './mathtext'

/**
 * The three A4 PDFs for a saved set. Everything is drawn from the same frozen snapshot, so numbering
 * and points agree across the student sheet, the marking guide and the point table.
 * Text is laid out by hand: stacked fractions, superscripts the font lacks, and blocks that keep a
 * task's heading, text and figure together on one page.
 */

export interface FontBytes {
  regular: Uint8Array | ArrayBuffer
  bold: Uint8Array | ArrayBuffer
}

const A4: [number, number] = [595.28, 841.89]
const M = 50 // margin
const INK = rgb(0.07, 0.09, 0.12)
const SOFT = rgb(0.33, 0.36, 0.4)
const LINE = rgb(0.72, 0.74, 0.77)
const BAND = rgb(0.95, 0.955, 0.965)

const SUP_PLAIN: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' }
const REPLACE: [RegExp, string][] = [
  [/∠/g, 'vinkel '],
  [/⇒/g, '=>'],
  [/⇔/g, '<=>'],
  [/∈/g, ' i '],
  [/⊥/g, ' vinkelret på '],
  [/∥/g, ' parallel med '],
  [/ℝ/g, 'R'],
  [/△/g, 'trekant '],
  [/[   ]/g, ' '],
  [/\t/g, '  '],
]

/** A piece of a word: normal, raised (power), lowered (index) or a vector (arrow above). */
type Seg = { s: string; sup: boolean; sub?: boolean; vec?: boolean }
type Run =
  | { t: 'word'; segs: Seg[]; font: PDFFont; size: number; w: number }
  | { t: 'space'; w: number }
  | { t: 'frac'; num: string; den: string; font: PDFFont; size: number; w: number; binom?: boolean }
  | { t: 'br' }
interface Line {
  runs: Run[]
  height: number
  frac: boolean
}

class Writer {
  page!: PDFPage
  y = 0
  readonly width = A4[0] - 2 * M
  private charset: Set<number>
  constructor(
    readonly pdf: PDFDocument,
    readonly regular: PDFFont,
    readonly bold: PDFFont,
  ) {
    this.charset = new Set(regular.getCharacterSet().filter((c) => bold.getCharacterSet().includes(c)))
    this.newPage()
  }

  newPage() {
    this.page = this.pdf.addPage(A4)
    this.y = A4[1] - M
  }

  /** Start a new page unless `h` fits. Returns true when a page was added. */
  ensure(h: number): boolean {
    if (this.y - h < M + 20 && this.y < A4[1] - M - 1) {
      this.newPage()
      return true
    }
    return false
  }

  clean(s: string): Seg[] {
    let t = s
    for (const [re, r] of REPLACE) t = t.replace(re, r)
    const segs: Seg[] = []
    for (const ch of t) {
      const cp = ch.codePointAt(0) as number
      let piece: Seg
      if (this.charset.has(cp)) piece = { s: ch, sup: false }
      else if (SUP_PLAIN[ch]) piece = { s: SUP_PLAIN[ch], sup: true }
      else piece = { s: '?', sup: false }
      const last = segs[segs.length - 1]
      if (last && last.sup === piece.sup && !last.sub && !last.vec) last.s += piece.s
      else segs.push(piece)
    }
    return segs
  }

  segWidth(segs: Seg[], font: PDFFont, size: number) {
    return segs.reduce((w, g) => w + font.widthOfTextAtSize(g.s, g.sup || g.sub ? size * 0.65 : size), 0)
  }

  textWidth(s: string, font: PDFFont, size: number) {
    return this.segWidth(this.clean(s), font, size)
  }

  /** Break text with fractions into lines of at most maxW. */
  layout(text: string, font: PDFFont, size: number, maxW: number): Line[] {
    const runs: Run[] = []
    let glue = false // the previous token ended without a space, so a power or index attaches to it
    for (const tok of tokenizeMath(text)) {
      if (tok.t === 'frac' || tok.t === 'binom') {
        const fs = size * 0.8
        const [a, b] = tok.t === 'frac' ? [tok.num, tok.den] : [tok.n, tok.k]
        const inner = Math.max(this.textWidth(a, font, fs), this.textWidth(b, font, fs)) + 3
        const paren = tok.t === 'binom' ? font.widthOfTextAtSize('(', size * 1.6) * 2 : 0
        runs.push({ t: 'frac', num: a, den: b, font, size, w: inner + paren, binom: tok.t === 'binom' })
        glue = true
        continue
      }
      if (tok.t === 'sup' || tok.t === 'sub' || tok.t === 'vec') {
        const segs = this.clean(tok.s).map((g) => ({ ...g, sup: tok.t === 'sup' || g.sup, sub: tok.t === 'sub', vec: tok.t === 'vec' }))
        const prev = runs[runs.length - 1]
        if (glue && prev?.t === 'word') {
          prev.segs.push(...segs)
          prev.w = this.segWidth(prev.segs, font, size)
        } else runs.push({ t: 'word', segs, font, size, w: this.segWidth(segs, font, size) })
        glue = true
        continue
      }
      for (const piece of tok.s.split(/(\n| +)/)) {
        if (!piece) continue
        if (piece === '\n') runs.push({ t: 'br' })
        else if (/^ +$/.test(piece)) runs.push({ t: 'space', w: font.widthOfTextAtSize(' ', size) * piece.length })
        else {
          const segs = this.clean(piece)
          const prev = runs[runs.length - 1]
          if (glue && prev?.t === 'word' && piece === tok.s.split(/(\n| +)/).find(Boolean)) {
            // text right after a power or index, e.g. "x²y" or "a₁b"
            prev.segs.push(...segs)
            prev.w = this.segWidth(prev.segs, font, size)
          } else runs.push({ t: 'word', segs, font, size, w: this.segWidth(segs, font, size) })
        }
      }
      glue = !/[\s]$/.test(tok.s)
    }
    const lines: Line[] = []
    let cur: Run[] = []
    let w = 0
    const push = () => {
      while (cur.length && cur[cur.length - 1].t === 'space') cur.pop()
      const frac = cur.some((r) => r.t === 'frac')
      lines.push({ runs: cur, frac, height: size * (frac ? 2.35 : 1.38) })
      cur = []
      w = 0
    }
    for (const r of runs) {
      if (r.t === 'br') {
        push()
        continue
      }
      if (r.t === 'space' && cur.length === 0) continue
      const rw = r.w
      // a word directly attached to a fraction (e.g. "2\frac{1}{3}") moves with it
      if (w + rw > maxW && cur.length && r.t !== 'space') push()
      cur.push(r)
      w += rw
    }
    if (cur.length || !lines.length) push()
    return lines
  }

  height(lines: Line[]) {
    return lines.reduce((h, l) => h + l.height, 0)
  }

  drawLines(lines: Line[], x: number, color = INK) {
    for (const line of lines) {
      const size = line.runs.find((r): r is Exclude<Run, { t: 'br' } | { t: 'space' }> => r.t === 'word' || r.t === 'frac')?.size ?? 11
      const base = this.y - (line.frac ? size * 1.5 : size * 1.0)
      let cx = x
      for (const r of line.runs) {
        if (r.t === 'space') cx += r.w
        else if (r.t === 'word') {
          cx = this.drawSegs(r.segs, cx, base, r.font, r.size, color)
        } else if (r.t === 'frac') {
          const fs = r.size * 0.8
          const bar = base + r.size * 0.3
          const pw = r.binom ? r.font.widthOfTextAtSize('(', r.size * 1.6) : 0
          const inner = r.w - 2 * pw
          if (r.binom) {
            this.page.drawText('(', { x: cx, y: base - r.size * 0.35, size: r.size * 1.6, font: r.font, color })
            this.page.drawText(')', { x: cx + pw + inner, y: base - r.size * 0.35, size: r.size * 1.6, font: r.font, color })
          }
          const ix = cx + pw
          const nw = this.textWidth(r.num, r.font, fs)
          const dw = this.textWidth(r.den, r.font, fs)
          this.drawSegs(this.clean(r.num), ix + (inner - nw) / 2, bar + 2.2, r.font, fs, color)
          this.drawSegs(this.clean(r.den), ix + (inner - dw) / 2, bar - fs * 0.78, r.font, fs, color)
          if (!r.binom) this.page.drawLine({ start: { x: ix + 0.5, y: bar }, end: { x: ix + inner - 0.5, y: bar }, thickness: 0.7, color })
          cx += r.w
        }
      }
      this.y -= line.height
    }
  }

  private drawSegs(segs: Seg[], x: number, y: number, font: PDFFont, size: number, color = INK): number {
    let cx = x
    for (const g of segs) {
      const fs = g.sup || g.sub ? size * 0.65 : size
      const dy = g.sup ? size * 0.38 : g.sub ? -size * 0.2 : 0
      this.page.drawText(g.s, { x: cx, y: y + dy, size: fs, font, color })
      const w = font.widthOfTextAtSize(g.s, fs)
      if (g.vec) {
        // arrow above the letter(s)
        const ay = y + size * 0.86
        this.page.drawLine({ start: { x: cx + 0.5, y: ay }, end: { x: cx + w, y: ay }, thickness: 0.6, color })
        this.page.drawLine({ start: { x: cx + w - 2.2, y: ay + 1.6 }, end: { x: cx + w, y: ay }, thickness: 0.6, color })
        this.page.drawLine({ start: { x: cx + w - 2.2, y: ay - 1.6 }, end: { x: cx + w, y: ay }, thickness: 0.6, color })
      }
      cx += w
    }
    return cx
  }

  /** A single line of plain text; anchor right when `right` is set. */
  text(s: string, x: number, opts: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; right?: boolean; y?: number } = {}) {
    const font = opts.font ?? this.regular
    const size = opts.size ?? 11
    const segs = this.clean(s)
    const w = this.segWidth(segs, font, size)
    this.drawSegs(segs, opts.right ? x - w : x, opts.y ?? this.y - size, font, size, opts.color ?? INK)
  }

  hline(y: number, x1 = M, x2 = A4[0] - M, color = LINE, thickness = 0.6) {
    this.page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness, color })
  }

  figure(task: Pick<Task, 'figure'>, maxW: number, maxH: number, withNote: boolean, left?: number): { h: number; draw: () => void } {
    const fig = task.figure
    if (!fig) return { h: 0, draw: () => {} }
    const l = layoutFigure(fig, maxW, maxH, 10)
    const note = withNote && !fig.grid ? 'Figuren er ikke målfast.' : ''
    const captionLines = [fig.caption, note].filter(Boolean)
    const h = l.height + captionLines.length * 11 + 6
    return {
      h,
      draw: () => {
        const ox = left !== undefined ? left + (maxW - l.width) / 2 : M + (this.width - l.width) / 2
        const top = this.y
        const X = (x: number) => ox + x
        const Y = (y: number) => top - y
        for (const p of l.prims) {
          if (p.k === 'gridline')
            this.page.drawLine({ start: { x: X(p.x1), y: Y(p.y1) }, end: { x: X(p.x2), y: Y(p.y2) }, thickness: 0.4, color: LINE })
          else if (p.k === 'poly') {
            const pts = p.closed ? [...p.pts, p.pts[0]] : p.pts
            for (let i = 0; i < pts.length - 1; i++)
              this.page.drawLine({
                start: { x: X(pts[i][0]), y: Y(pts[i][1]) },
                end: { x: X(pts[i + 1][0]), y: Y(pts[i + 1][1]) },
                thickness: p.weight,
                color: INK,
                dashArray: p.dashed ? [4, 3] : undefined,
                lineCap: 1,
              })
          } else if (p.k === 'circle')
            this.page.drawEllipse({
              x: X(p.cx),
              y: Y(p.cy),
              xScale: p.r,
              yScale: p.r,
              borderColor: INK,
              borderWidth: 1.2,
              borderDashArray: p.dashed ? [4, 3] : undefined,
            })
          else if (p.k === 'dot') this.page.drawCircle({ x: X(p.cx), y: Y(p.cy), size: 2.3, color: INK })
          else {
            const w = this.textWidth(p.s, this.regular, l.fontSize)
            this.text(p.s, X(p.x) - (p.anchor === 'middle' ? w / 2 : p.anchor === 'end' ? w : 0), { size: l.fontSize, y: Y(p.y) })
          }
        }
        this.y -= l.height + 2
        for (const c of captionLines) {
          const w = this.textWidth(c, this.regular, 8.5)
          this.text(c, M + (this.width - w) / 2, { size: 8.5, color: SOFT })
          this.y -= 11
        }
        this.y -= 4
      },
    }
  }

  footer(title: string, label: string) {
    const pages = this.pdf.getPages()
    pages.forEach((p, i) => {
      const s = `${label} · ${title} · Side ${i + 1} af ${pages.length}`
      const segs = this.clean(s)
      const w = this.segWidth(segs, this.regular, 8)
      let cx = (A4[0] - w) / 2
      for (const g of segs) {
        const fs = g.sup ? 8 * 0.65 : 8
        p.drawText(g.s, { x: cx, y: 30, size: fs, font: this.regular, color: SOFT })
        cx += this.regular.widthOfTextAtSize(g.s, fs)
      }
      const rights = `${copyrightLine()} ${LICENSE_LINE}`
      const rw = this.regular.widthOfTextAtSize(rights, 7)
      p.drawText(rights, { x: (A4[0] - rw) / 2, y: 19, size: 7, font: this.regular, color: SOFT })
    })
  }
}

/** Grey band with the task heading; long titles wrap instead of running into the right-hand text. */
function taskBand(w: Writer, left: string, right: string, rightSize: number) {
  const rw = right ? w.textWidth(right, w.regular, rightSize) + 12 : 0
  const lines = w.layout(left, w.bold, 12, w.width - rw)
  const h = 6 + lines.length * 15
  w.page.drawRectangle({ x: M - 4, y: w.y - h + 2, width: w.width + 8, height: h, color: BAND })
  if (right) w.text(right, A4[0] - M, { size: rightSize, color: SOFT, right: true, y: w.y - 12 })
  const top = w.y
  w.y -= 1
  for (const line of lines) {
    w.drawLines([{ ...line, height: 15 }], M)
  }
  w.y = top - h - 6
}

function bandHeight(w: Writer, left: string, right: string, rightSize: number) {
  const rw = right ? w.textWidth(right, w.regular, rightSize) + 12 : 0
  return 6 + w.layout(left, w.bold, 12, w.width - rw).length * 15 + 6
}

async function open(fonts: FontBytes, title: string) {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  pdf.setTitle(title)
  pdf.setLanguage('da-DK')
  pdf.setCreator('Opgavebanken')
  const regular = await pdf.embedFont(fonts.regular, { subset: true })
  const bold = await pdf.embedFont(fonts.bold, { subset: true })
  return new Writer(pdf, regular, bold)
}

const pts = (n: number) => `${n} ${n === 1 ? 'point' : 'point'}`

function header(w: Writer, heading: string, sub: string) {
  w.text(heading, M, { font: w.bold, size: 18 })
  w.y -= 24
  if (sub) {
    w.text(sub, M, { size: 11, color: SOFT })
    w.y -= 16
  }
}

function nameFields(w: Writer, fields: [string, number][]) {
  w.y -= 8
  let x = M
  const base = w.y - 11
  for (const [label, len] of fields) {
    w.text(`${label}:`, x, { size: 11, y: base })
    const lx = x + w.textWidth(`${label}:`, w.regular, 11) + 4
    w.hline(base - 2, lx, lx + len, INK, 0.6)
    x = lx + len + 16
  }
  w.y -= 26
}

/** 1. The student sheet: no answers, no teacher notes. */
export async function studentPdf(
  set: SavedSet,
  fonts: FontBytes,
  opts: { qrPng?: Uint8Array; images?: Map<string, Uint8Array> } = {},
): Promise<Uint8Array> {
  const w = await open(fonts, set.title)
  // illustrations (JPEG) are embedded once and drawn beside the task text
  const pics = new Map<string, Awaited<ReturnType<typeof w.pdf.embedJpg>>>()
  for (const [url, bytes] of opts.images ?? []) {
    try {
      pics.set(url, await w.pdf.embedJpg(bytes))
    } catch {
      /* not a JPEG: skip */
    }
  }
  const PIC_W = 150
  const PIC_H = 100
  const total = set.tasks.reduce((s, t) => s + taskPoints(t), 0)
  if (opts.qrPng) {
    // QR code to the digital version, top right
    const img = await w.pdf.embedPng(opts.qrPng)
    const size = 62
    w.page.drawImage(img, { x: A4[0] - M - size, y: A4[1] - M - size + 8, width: size, height: size })
    w.text('Digital udgave', A4[0] - M - size / 2 - w.textWidth('Digital udgave', w.regular, 7) / 2, { size: 7, color: SOFT, y: A4[1] - M - size + 1 })
  }
  header(w, set.title, '')
  nameFields(w, [
    ['Navn', 210],
    ['Klasse', 50],
    ['Dato', 90],
  ])
  const mins = set.tasks.reduce((m, t) => m + estMinutes(t), 0)
  const sections = set.exam ? sectionRanges(set.exam, set.tasks) : null
  if (sections && set.exam) examCover(w, set.exam.label === set.title ? '' : set.exam.label, sections)
  else {
    w.text(`Opgavesættet har ${set.tasks.length} opgaver og giver i alt ${pts(total)}. Forventet tid: ca. ${mins} minutter.`, M, { size: 10, color: SOFT })
    w.y -= 16
    w.hline(w.y)
    w.y -= 14
  }

  const textX = M + 26
  const textW = w.width - 26 - 46
  set.tasks.forEach((task, i) => {
    const sec = sections?.find((x) => x.start === i && x.count > 0)
    if (sec) {
      // every part of an exam starts on a new page
      w.newPage()
      sectionHead(w, sec, true)
    }
    const n = i + 1
    const headTitle = `Opgave ${n}  ·  ${task.title}`
    const pic = task.illustration ? pics.get(task.illustration) : undefined
    const intro = task.intro ? w.layout(task.intro, w.regular, 11, pic ? w.width - PIC_W - 14 : w.width) : []
    const fig = w.figure(task, w.width, 230, true)
    const introH = pic ? Math.max(w.height(intro), PIC_H + 4) : w.height(intro)
    const headH = bandHeight(w, headTitle, `(${pts(taskPoints(task))})`, 10) + introH + (intro.length || pic ? 4 : 0) + fig.h

    const parts = task.parts.map((p, j) => {
      const q = w.layout(p.question, w.regular, 11, textW)
      const lines = Math.min(9, 2 + 2 * p.points)
      return { p, j, q, lines, h: w.height(q) + 6 + lines * 20 + 8 }
    })

    // keep heading, text, figure and the first question together
    const first = parts[0]
    const firstQ = first ? w.height(first.q) + 26 : 0
    w.ensure(headH + firstQ)
    taskBand(w, headTitle, `(${pts(taskPoints(task))})`, 10)
    const top = w.y
    if (pic) w.page.drawImage(pic, { x: A4[0] - M - PIC_W, y: top - PIC_H, width: PIC_W, height: PIC_H })
    if (intro.length) {
      w.drawLines(intro, M)
      w.y -= 4
    }
    if (pic) w.y = Math.min(w.y, top - PIC_H - 8)
    fig.draw()

    for (const part of parts) {
      w.ensure(Math.min(part.h, w.height(part.q) + 6 + 3 * 20))
      const top = w.y
      const base = top - (part.q[0]?.frac ? 11 * 1.5 : 11)
      w.text(partLabel(n, part.j, task.parts.length), M, { font: w.bold, size: 11, y: base })
      w.text(`(${part.p.points} p)`, A4[0] - M, { size: 10, color: SOFT, right: true, y: base })
      w.drawLines(part.q, textX)
      w.y = Math.min(w.y, top - 14) - 6
      for (let k = 0; k < part.lines; k++) {
        if (w.ensure(20)) w.y -= 4
        w.y -= 20
        w.hline(w.y, textX, A4[0] - M, LINE, 0.5)
      }
      w.y -= 10
    }
    w.y -= 6
  })
  w.footer(set.title, 'Elevark')
  return w.pdf.save()
}

/** 2. The marking guide with the same numbering, answers, solutions and partial-credit criteria. */
export async function teacherPdf(set: SavedSet, fonts: FontBytes): Promise<Uint8Array> {
  const w = await open(fonts, `Rettevejledning – ${set.title}`)
  const total = set.tasks.reduce((s, t) => s + taskPoints(t), 0)
  header(w, 'Rettevejledning', set.title)
  w.text(`Maksimalt ${pts(total)}. Kun til læreren – udleveres ikke til eleverne.`, M, { size: 10, color: SOFT })
  w.y -= 16
  w.hline(w.y)
  w.y -= 14

  const ix = M + 26
  const iw = w.width - 26
  const sections = set.exam ? sectionRanges(set.exam, set.tasks) : null
  set.tasks.forEach((task, i) => {
    const sec = sections?.find((x) => x.start === i && x.count > 0)
    if (sec) {
      if (i > 0) w.newPage()
      sectionHead(w, sec, false)
    }
    const n = i + 1
    const intro = task.intro ? w.layout(task.intro, w.regular, 9.5, w.width) : []
    const fig = w.figure(task, w.width, 140, false)
    const head = `Opgave ${n}  ·  ${task.title}`
    const meta = `${pts(taskPoints(task))} · ${levelLabel(task, true)} · ${task.topic} · ${task.difficulty}`
    w.ensure(bandHeight(w, head, meta, 9) + w.height(intro) + fig.h + 60)
    taskBand(w, head, meta, 9)
    if (intro.length) {
      w.drawLines(intro, M, SOFT)
      w.y -= 4
    }
    fig.draw()

    task.parts.forEach((p, j) => {
      const q = w.layout(p.question, w.regular, 9.5, iw)
      const ans = w.layout(p.answer, w.bold, 11, iw - 44)
      const sol = w.layout(p.solution, w.regular, 10, iw)
      const crits = p.criteria.map((c) => w.layout(`${c.points} p: ${c.description}`, w.regular, 10, iw - 10))
      const h = w.height(q) + w.height(ans) + 14 + w.height(sol) + 14 + crits.reduce((s, c) => s + w.height(c), 0) + 16
      w.ensure(Math.min(h, 400))
      const top = w.y
      const base = top - (q[0]?.frac ? 9.5 * 1.5 : 9.5)
      w.text(partLabel(n, j, task.parts.length), M, { font: w.bold, size: 11, y: base })
      w.text(`${p.points} p`, A4[0] - M, { size: 10, right: true, y: base })
      w.drawLines(q, ix, SOFT)
      w.y = Math.min(w.y, top - 14) - 2
      const fy = w.y
      w.text('Facit:', ix, { font: w.bold, size: 10, color: SOFT, y: fy - 11 })
      w.drawLines(ans, ix + 44)
      w.y -= 3
      w.text('Løsningsforslag', ix, { font: w.bold, size: 9, color: SOFT })
      w.y -= 12
      w.drawLines(sol, ix)
      w.y -= 3
      w.text('Point (delpoint lægges sammen)', ix, { font: w.bold, size: 9, color: SOFT })
      w.y -= 12
      for (const c of crits) {
        w.text('•', ix, { size: 10, y: w.y - 10 })
        w.drawLines(c, ix + 10)
      }
      w.y -= 10
    })
    w.y -= 6
  })
  w.footer(set.title, 'Rettevejledning')
  return w.pdf.save()
}

/** 3. A printable point table: one row per task or sub-question, max points, empty score, total. */
export async function pointTablePdf(set: SavedSet, fonts: FontBytes): Promise<Uint8Array> {
  const w = await open(fonts, `Pointtabel – ${set.title}`)
  header(w, 'Pointtabel', set.title)
  nameFields(w, [
    ['Elevens navn', 230],
    ['Klasse', 60],
  ])
  const rows = pointRows(set)
  const total = rows.reduce((s, r) => s + r.max, 0)
  const cols = [M, M + 60, M + w.width - 190, M + w.width - 95, M + w.width]
  const RH = 24

  const head = () => {
    w.page.drawRectangle({ x: M, y: w.y - RH, width: w.width, height: RH, color: BAND })
    const by = w.y - RH + 8
    w.text('Opgave', cols[0] + 8, { font: w.bold, size: 10, y: by })
    w.text('Titel', cols[1] + 8, { font: w.bold, size: 10, y: by })
    w.text('Maks. point', cols[3] - 8, { font: w.bold, size: 10, right: true, y: by })
    w.text('Opnåede point', cols[4] - 8, { font: w.bold, size: 10, right: true, y: by })
    w.hline(w.y, M, M + w.width, INK, 0.8)
    w.y -= RH
    w.hline(w.y, M, M + w.width, INK, 0.8)
  }
  const verticals = (top: number, bottom: number) => {
    for (const x of cols) w.page.drawLine({ start: { x, y: top }, end: { x, y: bottom }, thickness: 0.6, color: INK })
  }
  const fit = (s: string, max: number) => {
    let t = s
    while (t && w.textWidth(t, w.regular, 10) > max) t = t.slice(0, -2)
    return t === s ? s : `${t.trimEnd()}…`
  }

  let top = w.y
  head()
  for (const r of rows) {
    if (w.y - RH < M + 60) {
      verticals(top, w.y)
      w.newPage()
      top = w.y
      head()
    }
    const by = w.y - RH + 8
    w.text(r.label, cols[0] + 8, { font: w.bold, size: 10, y: by })
    if (r.title) w.text(fit(r.title, cols[2] - cols[1] - 12), cols[1] + 8, { size: 10, y: by })
    w.text(String(r.max), cols[3] - 8, { size: 10, right: true, y: by })
    w.y -= RH
    w.hline(w.y, M, M + w.width, LINE, 0.5)
  }
  w.hline(w.y, M, M + w.width, INK, 1.2)
  const by = w.y - RH + 8
  w.text('I alt', cols[0] + 8, { font: w.bold, size: 11, y: by })
  w.text(String(total), cols[3] - 8, { font: w.bold, size: 11, right: true, y: by })
  w.y -= RH
  w.hline(w.y, M, M + w.width, INK, 1.2)
  verticals(top, w.y)
  if (set.exam) {
    // points per part, since each part of an exam gets its own mark
    w.y -= 22
    for (const sec of sectionRanges(set.exam, set.tasks)) {
      w.ensure(22)
      w.text(`${sec.title}:`, M, { font: w.bold, size: 10.5 })
      w.text(`______ af ${sec.points} point`, A4[0] - M, { size: 10.5, right: true })
      w.y -= 20
    }
  }
  w.footer(set.title, 'Pointtabel')
  return w.pdf.save()
}

/** 4. For a substitute teacher: the plan lesson by lesson, the teacher's note and short answers. */
export async function substitutePdf(set: SavedSet, fonts: FontBytes): Promise<Uint8Array> {
  const info = set.substitute
  const w = await open(fonts, `Vikarark – ${set.title}`)
  header(w, 'Vikarark · Matematik', [info?.className, info?.date, set.title].filter(Boolean).join(' · '))
  if (!info) {
    w.footer(set.title, 'Vikarark')
    return w.pdf.save()
  }
  const plans = planLessons(set.tasks, info)
  w.text(
    `${info.lessons} ${info.lessons === 1 ? 'lektion' : 'lektioner'} à ${info.minutesPerLesson} min · ${set.tasks.length} opgaver i elevernes opgavesæt`,
    M,
    { size: 10.5, color: SOFT },
  )
  w.y -= 18
  if (info.note.trim()) {
    const lines = w.layout(info.note.trim(), w.regular, 10.5, w.width - 24)
    const h = w.height(lines) + 30
    w.ensure(h)
    w.page.drawRectangle({ x: M, y: w.y - h, width: w.width, height: h, color: BAND })
    w.page.drawRectangle({ x: M, y: w.y - h, width: 3, height: h, color: INK })
    w.y -= 8
    w.text('Besked fra læreren', M + 12, { font: w.bold, size: 10.5 })
    w.y -= 16
    w.drawLines(lines, M + 12)
    w.y -= 14
  }
  for (const p of plans) {
    w.ensure(90)
    w.y -= 6
    w.text(`Lektion ${p.lesson}`, M, { font: w.bold, size: 13 })
    w.y -= 18
    for (const st of p.steps) {
      const lines = w.layout(st.text, w.regular, 10.5, w.width - 70)
      w.ensure(w.height(lines) + 4)
      if (st.minutes) w.text(`${st.minutes} min`, M, { size: 10.5, color: SOFT })
      w.drawLines(lines, M + 70)
      w.y -= 4
    }
    w.y -= 6
    w.hline(w.y)
    w.y -= 12
  }
  w.ensure(60)
  w.y -= 6
  w.text('Facit', M, { font: w.bold, size: 13 })
  w.y -= 18
  set.tasks.forEach((t, i) => {
    w.ensure(30)
    w.text(`Opgave ${i + 1} · ${t.title}`, M, { font: w.bold, size: 10.5 })
    w.y -= 15
    t.parts.forEach((part, j) => {
      const label = partLabel(i + 1, j, t.parts.length) || `${i + 1}`
      const lines = w.layout(part.answer, w.regular, 10, w.width - 50)
      w.ensure(w.height(lines) + 2)
      w.text(label, M + 8, { font: w.bold, size: 10 })
      w.drawLines(lines, M + 50)
      w.y -= 2
    })
    w.y -= 8
  })
  w.footer(set.title, 'Vikarark')
  return w.pdf.save()
}

/** A box in a mind-map page: number badge, heading, text, a worked example, a drawing, answer lines. */
export interface MMBox {
  heading: string
  text?: string
  example?: string
  visual?: Visual
  lines?: number
}

/** A page in the "tankekort" style: the subject in a bubble in the middle, numbered boxes around it. */
export interface MMSpec {
  title: string
  label: string
  intro?: string
  introFigure?: Pick<Task, 'figure'> | null
  center: string
  centerNote?: string
  boxes: MMBox[]
  bottom: { title: string; color: string; items: string[]; answerLines?: boolean }[]
  facit?: string
}


const hex = (raw: string) => {
  const h = raw.length === 4 ? `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}` : raw
  return rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)
}
const tint = (h: string, k = 0.9) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  return rgb(...(c.map((x) => x + (1 - x) * k) as [number, number, number]))
}
const roundRect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y} L${x + w - r} ${y} A${r} ${r} 0 0 1 ${x + w} ${y + r} L${x + w} ${y + h - r} A${r} ${r} 0 0 1 ${x + w - r} ${y + h} L${x + r} ${y + h} A${r} ${r} 0 0 1 ${x} ${y + h - r} L${x} ${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`

/** Draws one mind-map page (top-down coordinates inside; pdf-lib's are bottom-up). */
function mindMapPage(w: Writer, spec: MMSpec) {
  const H = A4[1]
  const P = (top: number) => H - top
  const svg = (d: string, o: { fill?: ReturnType<typeof rgb>; stroke?: ReturnType<typeof rgb>; width?: number; dash?: boolean } = {}) =>
    w.page.drawSvgPath(d, { x: 0, y: H, color: o.fill, borderColor: o.stroke, borderWidth: o.stroke ? (o.width ?? 1) : undefined, borderDashArray: o.dash ? [3, 2] : undefined })

  // title
  const tw = w.textWidth(spec.title, w.bold, 26)
  w.text(spec.title, (A4[0] - tw) / 2, { font: w.bold, size: 26, y: P(56) })
  w.page.drawLine({ start: { x: (A4[0] - tw) / 2, y: P(62) }, end: { x: (A4[0] + tw) / 2, y: P(62) }, thickness: 3, color: hex('#eca53e') })
  w.text(spec.label, A4[0] - M, { size: 8.5, color: SOFT, right: true, y: P(24) })
  let top = 78

  // the banner under the title (definition, or a task's text with its figure)
  if (spec.intro) {
    const figW = spec.introFigure?.figure ? 170 : 0
    const lines = w.layout(spec.intro, w.regular, 10.5, w.width - 28 - figW)
    const fig = figW ? w.figure(spec.introFigure!, figW - 10, 140, false, A4[0] - M - figW) : null
    const h = Math.max(w.height(lines), fig?.h ?? 0) + 20
    svg(roundRect(M, top, w.width, h, 10), { fill: hex('#fdf3e2'), stroke: hex('#eca53e'), width: 1.2 })
    w.y = P(top + 10)
    w.drawLines(lines, M + 14)
    if (fig) {
      w.y = P(top + 10)
      fig.draw()
    }
    top += h + 14
  }

  // bottom panels
  const PW = spec.bottom.length ? (w.width - 12 * (spec.bottom.length - 1)) / spec.bottom.length : 0
  const panels = spec.bottom.map((b) => {
    const items = b.items.map((t, i) => w.layout(b.answerLines ? `${i + 1})  ${t}` : `•  ${t}`, w.regular, 9.5, PW - 24))
    const h = 30 + items.reduce((s, l) => s + w.height(l) + (b.answerLines ? 20 : 3), 0)
    return { ...b, itemLines: items, h }
  })
  const bottomH = panels.length ? Math.max(...panels.map((p) => p.h)) : 0
  const bottomTop = H - M - 26 - bottomH
  const areaTop = top + 4
  const area = bottomTop - areaTop - 14

  // boxes in two columns around the bubble
  const colW = 166
  const inner = colW - 20
  const measure = (b: MMBox, vh: number, size: number) => {
    const head = w.layout(b.heading, w.bold, size + 1.5, inner - 26)
    const text = b.text ? w.layout(b.text, w.regular, size, inner) : []
    const ex = b.example?.trim() ? w.layout(b.example, w.regular, size + 0.5, inner - 12) : []
    const prims = visualPrims(b.visual, inner, vh)
    const h = 12 + Math.max(18, w.height(head)) + (text.length ? w.height(text) + 4 : 0) + (ex.length ? w.height(ex) + 12 : 0) + (prims ? vh + 6 : 0) + (b.lines ?? 0) * 18 + 8
    return { head, text, ex, prims, h }
  }
  const half = Math.ceil(spec.boxes.length / 2)
  const cols = [spec.boxes.slice(0, half), spec.boxes.slice(half)]
  let vh = 66
  let size = 9.5
  let m = spec.boxes.map((b) => measure(b, vh, size))
  const colH = () => [m.slice(0, half), m.slice(half)].map((c) => c.reduce((s, x) => s + x.h, 0) + 10 * Math.max(0, c.length - 1))
  for (const [v, sz] of [[54, 9.5], [44, 9], [36, 8.5]] as const) {
    if (Math.max(...colH()) <= area) break
    vh = v
    size = sz
    m = spec.boxes.map((b) => measure(b, vh, size))
  }
  const cx = A4[0] / 2
  const cy = areaTop + area / 2
  const rx = Math.min((w.width - 2 * colW) / 2 - 18, 66)
  const ry = 40
  const placed: { x: number; y: number; h: number; side: 0 | 1; i: number }[] = []
  cols.forEach((col, side) => {
    const ms = m.slice(side ? half : 0, side ? undefined : half)
    const total = colH()[side]
    const gap = col.length > 1 ? Math.min(22, Math.max(10, (area - total + 10 * (col.length - 1)) / (col.length + 1))) : 0
    let y = areaTop + Math.max(0, (area - (total - 10 * Math.max(0, col.length - 1) + gap * (col.length - 1))) / 2)
    ms.forEach((mm, k) => {
      placed.push({ x: side ? A4[0] - M - colW : M, y, h: mm.h, side: side as 0 | 1, i: (side ? half : 0) + k })
      y += mm.h + gap
    })
  })
  // connectors first, so the boxes and the bubble lie on top
  for (const p of placed) {
    const color = MM_COLORS[p.i % MM_COLORS.length]
    const ex = p.side ? p.x : p.x + colW
    const ey = p.y + 20
    // start on the bubble's edge, in the direction of the box
    const ang = Math.atan2((ey - cy) / ry, (ex - cx) / rx)
    const sx = cx + rx * Math.cos(ang)
    const sy = cy + ry * Math.sin(ang)
    const mx = (sx + ex) / 2
    svg(`M${sx} ${sy} C${mx} ${sy} ${mx} ${ey} ${ex} ${ey}`, { stroke: hex(color), width: 2 })
    w.page.drawCircle({ x: ex, y: P(ey), size: 2.6, color: hex(color) })
  }
  for (const p of placed) {
    const b = spec.boxes[p.i]
    const mm = m[p.i]
    const color = MM_COLORS[p.i % MM_COLORS.length]
    svg(roundRect(p.x, p.y, colW, p.h, 8), { fill: rgb(1, 1, 1), stroke: hex(color), width: 1.4 })
    w.page.drawCircle({ x: p.x + 15, y: P(p.y + 15), size: 8, color: hex(color) })
    const num = String(p.i + 1)
    w.page.drawText(num, { x: p.x + 15 - w.bold.widthOfTextAtSize(num, 9.5) / 2, y: P(p.y + 18.3), size: 9.5, font: w.bold, color: rgb(1, 1, 1) })
    w.y = P(p.y + 8)
    w.drawLines(mm.head, p.x + 30)
    let y = Math.max(p.y + 32, H - w.y + 3)
    if (mm.text.length) {
      w.y = P(y)
      w.drawLines(mm.text, p.x + 10, SOFT)
      y = H - w.y + 4
    }
    if (mm.ex.length) {
      const eh = w.height(mm.ex) + 8
      svg(roundRect(p.x + 8, y, colW - 16, eh, 5), { fill: tint(color, 0.88) })
      w.y = P(y + 3)
      w.drawLines(mm.ex, p.x + 14)
      y += eh + 4
    }
    if (mm.prims) {
      drawVisual(w, mm.prims, p.x + 10, y + 2)
      y += vh + 6
    }
    for (let l = 0; l < (b.lines ?? 0); l++) {
      w.page.drawLine({ start: { x: p.x + 10, y: P(y + 14) }, end: { x: p.x + colW - 10, y: P(y + 14) }, thickness: 0.6, color: LINE })
      y += 18
    }
  }
  // the bubble
  svg(`M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`, { fill: rgb(1, 1, 1), stroke: INK, width: 2.4 })
  const cl = w.layout(spec.center, w.bold, spec.center.length > 12 ? 12 : 15, rx * 2 - 22)
  w.y = P(cy - w.height(cl) / 2)
  for (const line of cl) {
    const lw = line.runs.reduce((s, r) => s + ('w' in r ? r.w : 0), 0)
    w.drawLines([line], cx - lw / 2)
  }
  if (spec.centerNote) {
    const nl = w.layout(spec.centerNote, w.regular, 8.5, rx * 2)
    w.y = P(cy + ry + 8)
    for (const line of nl) {
      const lw = line.runs.reduce((s, r) => s + ('w' in r ? r.w : 0), 0)
      w.drawLines([line], cx - lw / 2, SOFT)
    }
  }

  // bottom panels
  panels.forEach((p, i) => {
    const x = M + i * (PW + 12)
    svg(roundRect(x, bottomTop, PW, p.h, 8), { fill: tint(p.color, 0.93), stroke: hex(p.color), width: 1.2 })
    w.text(p.title, x + 12, { font: w.bold, size: 11, color: hex(p.color), y: P(bottomTop + 18) })
    w.y = P(bottomTop + 24)
    for (const l of p.itemLines) {
      w.drawLines(l, x + 12)
      if (p.answerLines) {
        w.page.drawLine({ start: { x: x + 26, y: w.y - 12 }, end: { x: x + PW - 14, y: w.y - 12 }, thickness: 0.6, color: LINE })
        w.y -= 20
      } else w.y -= 3
    }
  })
  if (spec.facit)
    w.page.drawText(spec.facit, { x: A4[0] - M, y: 46, size: 8.5, font: w.regular, color: SOFT, rotate: degrees(180) })
}

/** Draws a small drawing (see visuals.ts) with its top-left corner at x, top (top-down). */
function drawVisual(w: Writer, prims: VPrim[], x: number, top: number) {
  const H = A4[1]
  for (const p of prims) {
    if (p.k === 'path')
      w.page.drawSvgPath(p.d, {
        x,
        y: H - top,
        color: p.fill && p.fill !== 'none' ? hex(p.fill) : undefined,
        borderColor: p.stroke ? hex(p.stroke) : undefined,
        borderWidth: p.stroke ? (p.w ?? 1) : undefined,
        borderDashArray: p.dash ? [3, 2] : undefined,
      })
    else {
      const font = p.bold ? w.bold : w.regular
      const s = p.s.replace(/−/g, '-')
      const tw = font.widthOfTextAtSize(s, p.size)
      const dx = p.anchor === 'end' ? -tw : p.anchor === 'start' ? 0 : -tw / 2
      w.page.drawText(s, { x: x + p.x + dx, y: H - top - p.y, size: p.size, font, color: hex(p.fill ?? VC.ink) })
    }
  }
}

const plainFacit = (s: string) => s.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1/$2').replace(/\^2/g, '²').replace(/\^3/g, '³').replace(/\\cdot/g, '·')

/** 5. Tankekort: one topic on one A4 page in the mind-map style, for the students. */
export async function cardPdf(card: Card, fonts: FontBytes): Promise<Uint8Array> {
  const w = await open(fonts, `Tankekort – ${card.title}`)
  mindMapPage(w, {
    title: card.title,
    label: `Tankekort · ${levelLabel(card)}`,
    intro: card.definition,
    introFigure: card.figure ? card : null,
    center: card.title,
    centerNote: card.keywords.length ? card.keywords.join(' · ') : undefined,
    boxes: card.boxes.map((b) => ({ heading: b.heading, text: b.text, example: b.example, visual: b.visual })),
    bottom: [
      { title: 'Pas på', color: '#c2413a', items: card.pitfalls },
      { title: 'Prøv selv', color: '#2f6fb3', items: card.tryIt.map((t) => t.question), answerLines: true },
    ],
    facit: `Facit: ${card.tryIt.map((t, i) => `${i + 1}) ${plainFacit(t.answer)}`).join('   ')}`,
  })
  w.footer(card.title, 'Tankekort')
  return w.pdf.save()
}

/** 6. Visual task sheets: each task on its own page in the mind-map style. */
export async function visualTasksPdf(
  title: string,
  tasks: { task: Task; remember?: { heading: string; text: string; example: string; visual?: Visual } }[],
  fonts: FontBytes,
): Promise<Uint8Array> {
  const w = await open(fonts, title)
  tasks.forEach(({ task, remember }, i) => {
    if (i > 0) w.newPage()
    const boxes: MMBox[] = task.parts.map((p, j) => ({
      heading: task.parts.length > 1 ? `Delopgave ${String.fromCharCode(97 + j)}` : 'Opgaven',
      text: p.question,
      lines: 3,
    }))
    if (remember) boxes.push({ heading: `Husk: ${remember.heading}`, text: remember.text, example: remember.example, visual: remember.visual })
    mindMapPage(w, {
      title: task.title,
      label: `${levelLabel(task)} · ${task.topic} · ${taskPoints(task)} point`,
      intro: task.intro || undefined,
      introFigure: task.figure ? task : null,
      center: task.topic,
      centerNote: `Opgave ${i + 1} af ${tasks.length}`,
      boxes,
      bottom: [{ title: 'Mine mellemregninger', color: '#6b7785', items: ['', ''], answerLines: true }],
    })
  })
  w.footer(title, 'Opgaveark')
  return w.pdf.save()
}

type Section = ReturnType<typeof sectionRanges>[number]

const hours = (m: number) => (m % 60 === 0 ? `${m / 60} ${m === 60 ? 'time' : 'timer'}` : m > 60 ? `${Math.floor(m / 60)} t ${m % 60} min` : `${m} minutter`)

/** The first page of an exam: what it is, its parts, times and rules. */
function examCover(w: Writer, label: string, sections: Section[]) {
  w.y -= 6
  if (label) {
    w.text(label, M, { font: w.bold, size: 14 })
    w.y -= 26
  } else w.y -= 8
  for (const s of sections) {
    w.ensure(60)
    w.text(s.title, M, { font: w.bold, size: 11.5 })
    w.text(`${hours(s.minutes)} · ${s.count} opgaver · ${pts(s.points)}`, A4[0] - M, { size: 10.5, right: true, color: SOFT })
    w.y -= 16
    w.drawLines(w.layout(s.note, w.regular, 10, w.width), M, SOFT)
    w.y -= 12
  }
  const general = [
    'Skriv tydeligt, og vis dine mellemregninger. Svar uden begrundelse kan give færre point.',
    'Opgaverne er stillet med de letteste først i hver del. Du behøver ikke løse dem i rækkefølge.',
    'Skriv dit navn på alle ark, du afleverer.',
  ]
  w.hline(w.y)
  w.y -= 18
  for (const g of general) {
    w.drawLines(w.layout(`•  ${g}`, w.regular, 10.5, w.width), M)
    w.y -= 4
  }
  w.y -= 8
}

/** Heading at the start of each part of an exam. */
function sectionHead(w: Writer, s: Section, withNote: boolean) {
  w.text(s.title, M, { font: w.bold, size: 16 })
  w.text(`${hours(s.minutes)} · ${pts(s.points)}`, A4[0] - M, { size: 11, right: true, color: SOFT })
  w.y -= 18
  if (withNote) {
    w.drawLines(w.layout(s.note, w.regular, 10, w.width), M, SOFT)
    w.y -= 6
  }
  w.hline(w.y, M, A4[0] - M, INK, 1)
  w.y -= 16
}
