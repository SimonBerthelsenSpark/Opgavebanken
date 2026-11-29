import { describe, expect, it } from 'vitest'
import type { Figure } from '../src/shared/domain'
import { layoutFigure } from '../src/shared/figure'

const shape = (o: Partial<Figure['shapes'][number]>): Figure['shapes'][number] => ({
  kind: 'polygon',
  points: [],
  radius: 0,
  sideLabels: [],
  rightAngles: [],
  dashed: false,
  label: '',
  ...o,
})

// The flagpole task that came out as a few pixels of overlapping labels
const flag: Figure = {
  unit: 'm',
  grid: false,
  caption: '',
  shapes: [
    shape({ points: [[0, 0], [2, 0], [0, 1.5]], sideLabels: ['2 m', '', '1,5 m'], rightAngles: [0], label: 'Målestok' }),
    shape({ points: [[4, 0], [13.2, 0], [4, 6.9]], sideLabels: ['9,2 m', '', 'h'], rightAngles: [0], label: 'Flagstang' }),
    shape({ kind: 'segment', points: [[0, -0.6], [2, -0.6]], label: 'Målestokkens skygge', dashed: true }),
    shape({ kind: 'segment', points: [[4, -0.6], [13.2, -0.6]], label: 'Flagstangens skygge', dashed: true }),
  ],
}

describe('figure layout', () => {
  it('keeps the drawing large when labels are long, and fits the box', () => {
    const l = layoutFigure(flag, 360, 240, 13)
    expect(l.width).toBeLessThanOrEqual(360.5)
    expect(l.height).toBeLessThanOrEqual(240.5)
    const xs = l.prims.flatMap((p) => (p.k === 'poly' ? p.pts.map((q) => q[0]) : []))
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(200)
    for (const p of l.prims) if (p.k === 'text') expect(p.x).toBeGreaterThan(0)
  })
})

describe('layout problems', () => {
  it('accepts the flagpole figure and a plain rectangle', async () => {
    const { layoutProblems } = await import('../src/shared/figure')
    expect(layoutProblems(flag)).toEqual([])
    const rect: Figure = { unit: 'cm', grid: false, caption: '', shapes: [shape({ points: [[0, 0], [8, 0], [8, 5], [0, 5]], sideLabels: ['8 cm', '5 cm', '', ''] })] }
    expect(layoutProblems(rect)).toEqual([])
  })
  it('flags labels so long that the drawing shrinks', async () => {
    const { layoutProblems } = await import('../src/shared/figure')
    const long = 'Den lange skygge som stangen kaster om eftermiddagen'
    const f: Figure = { unit: 'm', grid: false, caption: '', shapes: [shape({ kind: 'segment', points: [[0, 0], [1, 0]], label: long }), shape({ kind: 'segment', points: [[0, 0.2], [1, 0.2]], label: long })] }
    expect(layoutProblems(f).length).toBeGreaterThan(0)
  })
})
