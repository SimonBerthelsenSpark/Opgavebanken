import { describe, expect, it } from 'vitest'
import type { Task } from '../src/shared/domain'
import { AREAS, DIFFICULTIES, estMinutes } from '../src/shared/domain'
import { buildExam, sectionRanges, examInfo, suitsNoAids } from '../src/shared/exam'
import { blockWeeks, buildCourse, tasksForBlock } from '../src/shared/course'

let n = 0
const mk = (grade: number, area: string, difficulty: string, parts = 2, topic = 'Brøker'): Task =>
  ({
    id: `t${n++}`,
    title: `Opgave ${n}`,
    intro: '',
    figure: null,
    parts: Array.from({ length: parts }, () => ({ question: 'q', answer: 'a', solution: 's', points: 2, criteria: [{ points: 2, description: 'd' }], check: { expression: '1', value: 1, unit: '' } })),
    grade,
    area,
    topic,
    difficulty,
    verified: [],
    createdAt: 0,
    ownerUid: 'u',
  }) as unknown as Task

const bank: Task[] = []
for (const area of AREAS.slice(0, 4)) for (const d of DIFFICULTIES) for (let i = 0; i < 6; i++) bank.push(mk(9, area, d, d === 'Let' ? 1 : d === 'Svær' ? 4 : 2))

describe('exams', () => {
  it('fills FP9 with two parts, short easy tasks without aids, no task twice', () => {
    const ex = buildExam(bank, 'fp9', () => 0.5)
    expect(ex.sections).toHaveLength(2)
    const [p1, p2] = ex.sections
    expect(p1.tasks.every(suitsNoAids)).toBe(true)
    expect(p1.minutes).toBeGreaterThanOrEqual(50)
    expect(p1.minutes).toBeLessThanOrEqual(64)
    expect(p2.minutes).toBeGreaterThanOrEqual(170)
    const ids = [...p1.tasks, ...p2.tasks].map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(p2.tasks.map((t) => t.area)).size).toBe(4)
    const info = examInfo(ex)
    const ranges = sectionRanges(info, [...p1.tasks, ...p2.tasks])
    expect(ranges[1].start).toBe(p1.tasks.length)
    expect(ranges[0].points + ranges[1].points).toBe([...p1.tasks, ...p2.tasks].reduce((s, t) => s + t.parts.length * 2, 0))
  })
  it('FP10 is one 4-hour part', () => {
    const ex = buildExam(bank, 'fp10', () => 0.3)
    expect(ex.sections).toHaveLength(1)
    expect(ex.sections[0].tasks.reduce((m, t) => m + estMinutes(t), 0)).toBeLessThanOrEqual(244)
  })
})

describe('course plans', () => {
  it('spreads the topics over the weeks and ends with revision', () => {
    const plan = buildCourse('8', 'year')
    expect(plan.blocks.reduce((s, b) => s + b.weeks, 0)).toBe(38)
    expect(plan.blocks.at(-1)?.review).toBe(true)
    expect(new Set(plan.blocks.slice(0, 4).map((b) => b.area)).size).toBeGreaterThan(1)
    const w = blockWeeks(plan)
    expect(w[0].from).toBe(33)
    expect(w.at(-1)?.to).toBe(18)
  })
  it('finds bank tasks on the topic and level', () => {
    const t = [mk(8, 'Tal og regnestrategier', 'Let', 2, 'Brøker og procent'), mk(7, 'Tal og regnestrategier', 'Let', 2, 'Brøker')]
    expect(tasksForBlock(t, '8', { area: 'Tal og regnestrategier', topic: 'Brøker', weeks: 2 })).toHaveLength(1)
  })
})

describe('10. klasse', () => {
  it('is a folkeskole level of its own, apart from 1.g', async () => {
    const { levelLabel, levelOf, neighbours } = await import('../src/shared/levels')
    const { GRADE_TOPICS, stageFor } = await import('../src/shared/progression')
    expect(levelLabel({ grade: 10, niveau: null })).toBe('10. klasse')
    expect(levelLabel({ grade: 10, niveau: 'C' })).toBe('1.g – Matematik C')
    expect(levelOf('10').school).toBe('folkeskole')
    expect(neighbours('10').map((l) => l.key)).toEqual(['9'])
    expect(stageFor('10').name).toBe('10. klassetrin')
    expect(Object.keys(GRADE_TOPICS['10'] ?? {})).toHaveLength(4)
    expect(buildCourse('10', 'year').blocks.length).toBeGreaterThan(5)
  })
})

describe('exit tickets', () => {
  it('reads Danish numbers, units and fractions', async () => {
    const { parseAnswer, isRight } = await import('../src/shared/exit')
    expect(parseAnswer('12,5')).toBe(12.5)
    expect(parseAnswer(' 12,5 cm²')).toBe(12.5)
    expect(parseAnswer('12 500 kr.')).toBe(12500)
    expect(parseAnswer('3/4')).toBe(0.75)
    expect(parseAnswer('1 1/2')).toBe(1.5)
    expect(parseAnswer('−4')).toBe(-4)
    expect(parseAnswer('ved ikke')).toBeNull()
    expect(isRight('6,9', 6.9)).toBe(true)
    expect(isRight('6,95', 6.9)).toBe(true)
    expect(isRight('7,1', 6.9)).toBe(false)
    expect(isRight('25 %', 25)).toBe(true)
  })
})

describe('substitute plan', () => {
  it('spreads the tasks over the lessons and ends by collecting the sheets', async () => {
    const { planLessons, workMinutes } = await import('../src/shared/substitute')
    const tasks = [1, 2, 3, 4, 5].map(() => ({ parts: [], grade: 5, minutes: 15 }))
    const plan = planLessons(tasks as never, { lessons: 2, minutesPerLesson: 45 })
    expect(workMinutes({ lessons: 2, minutesPerLesson: 45 })).toBe(70)
    expect(plan[0].tasks).toEqual([1, 2])
    expect(plan[1].tasks).toEqual([3, 4, 5])
    expect(plan[1].steps.at(-1)?.text).toContain('Saml opgavesættene ind')
  })
})

describe('exit candidates', () => {
  it('skips tasks whose written answer does not match the key', async () => {
    const { exitCandidates } = await import('../src/shared/exit')
    const good = mk(5, 'Tal og regnestrategier', 'Let', 1)
    good.parts[0] = { ...good.parts[0], answer: 'Arealet er 24 cm^2', check: { expression: '4*6', value: 24, unit: 'cm^2' } }
    const bad = mk(5, 'Tal og regnestrategier', 'Let', 1)
    bad.parts[0] = { ...bad.parts[0], answer: '34', check: { expression: '3/4', value: 0.75, unit: '' } }
    expect(exitCandidates([good, bad], '5', '').map((p) => p.task.id)).toEqual([good.id])
  })
})

describe('tankekort', () => {
  it('recomputes the examples and answers, and catches a wrong one', async () => {
    const { mockCard } = await import('../netlify/functions/_lib/mock')
    const { checkCard, cardContentSchema, findCard } = await import('../src/shared/cards')
    const card = cardContentSchema.parse(mockCard([{ role: 'user', content: 'Emne: Procent' }]))
    expect(checkCard(card)).toEqual({ issues: [], checked: 6 })
    const wrong = { ...card, boxes: card.boxes.map((b, i) => (i === 1 ? { ...b, example: '25 % af 80 = 25' } : b)) }
    const r = checkCard(wrong)
    expect(r.issues.length).toBe(1)
    expect(r.issues[0].message).toContain('Felt 2')
    const stored = [
      { grade: 6, niveau: null, topic: 'Procent', createdAt: 1 },
      { grade: 6, niveau: null, topic: 'Procent og rabat', createdAt: 2 },
      { grade: 7, niveau: null, topic: 'Procent', createdAt: 3 },
    ]
    expect(findCard(stored, '6', 'procent')?.createdAt).toBe(2)
    expect(findCard(stored, '8', 'Procent')).toBeUndefined()
  })
})
