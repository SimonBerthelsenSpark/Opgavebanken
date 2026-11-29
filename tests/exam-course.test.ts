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
