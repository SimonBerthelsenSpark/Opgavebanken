import { AREAS, type Task } from './domain'
import { levelKey } from './levels'
import { GRADE_TOPICS } from './progression'

/** A course plan: the year (or a half year) as blocks of weeks, one topic per block. */
export interface CourseBlock {
  area: string
  topic: string
  weeks: number
  /** The last block: revision and an exam. */
  review?: boolean
}

export interface CoursePlan {
  level: string
  period: PeriodKey
  startWeek: number
  blocks: CourseBlock[]
  updatedAt: number
}

export type PeriodKey = 'year' | 'autumn' | 'spring'

export const PERIODS: Record<PeriodKey, { label: string; startWeek: number; weeks: number }> = {
  year: { label: 'Hele skoleåret (uge 33–25)', startWeek: 33, weeks: 38 },
  autumn: { label: 'Efteråret (uge 33–51)', startWeek: 33, weeks: 17 },
  spring: { label: 'Foråret (uge 2–25)', startWeek: 2, weeks: 21 },
}

/** The level's topics with the areas taken in turn, so the weeks do not dwell on one area. */
export function levelTopics(level: string): { area: string; topic: string }[] {
  const row = GRADE_TOPICS[level] ?? {}
  const lists = AREAS.map((area) => (row[area] ?? []).map((topic) => ({ area, topic })))
  const out: { area: string; topic: string }[] = []
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i]) out.push(l[i])
  return out
}

/** A first plan: the level's topics spread evenly over the weeks, with a revision block at the end. */
export function buildCourse(level: string, period: PeriodKey): CoursePlan {
  const { startWeek, weeks } = PERIODS[period]
  const reviewWeeks = weeks >= 30 ? 2 : 1
  const free = weeks - reviewWeeks
  let topics = levelTopics(level)
  if (topics.length > free) topics = topics.slice(0, free)
  const base = topics.length ? Math.floor(free / topics.length) : 0
  let extra = free - base * topics.length
  const blocks: CourseBlock[] = topics.map((t) => ({ ...t, weeks: base + (extra-- > 0 ? 1 : 0) }))
  blocks.push({ area: '', topic: 'Repetition og prøve', weeks: reviewWeeks, review: true })
  return { level, period, startWeek, blocks, updatedAt: Date.now() }
}

/** School weeks run 33 … 52, 1 … 32. */
export const weekNo = (start: number, offset: number) => ((start - 1 + offset) % 52) + 1

/** "Uge 33–35" for each block. */
export function blockWeeks(plan: Pick<CoursePlan, 'startWeek' | 'blocks'>): { from: number; to: number }[] {
  let off = 0
  return plan.blocks.map((b) => {
    const r = { from: weekNo(plan.startWeek, off), to: weekNo(plan.startWeek, off + Math.max(1, b.weeks) - 1) }
    off += Math.max(1, b.weeks)
    return r
  })
}

const fold = (s: string) => s.toLocaleLowerCase('da').trim()

/** Bank tasks for a block: same level, and a topic that matches the block's topic. */
export function tasksForBlock(bank: Task[], level: string, block: CourseBlock): Task[] {
  const onLevel = bank.filter((t) => levelKey(t) === level)
  if (block.review) return onLevel
  const b = fold(block.topic)
  return onLevel.filter((t) => {
    const x = fold(t.topic)
    return x === b || x.includes(b) || b.includes(x)
  })
}
