import { AREAS, DIFFICULTIES, estMinutes, type Task } from './domain'
import { levelKey } from './levels'

const matchesLevel = (t: Task, level: string) => levelKey(t) === level

/**
 * Exams in the format of the official tests (Folkeskolens prøver, maj 2026):
 * FP9 has a 1-hour part without aids followed by a 3-hour part with aids; FP10 is one 4-hour
 * written exam with aids. Year exams for 7th and 8th grade use the FP9 structure, shorter.
 */
export type ExamKind = 'fp9' | 'fp10' | 'aar8' | 'aar7'

export interface ExamSection {
  title: string
  aids: boolean
  minutes: number
  note: string
  /** Number of tasks in this section; sections follow each other in the set's task list. */
  count: number
}

export interface ExamInfo {
  kind: ExamKind
  label: string
  sections: ExamSection[]
}

const NO_AIDS = 'Du må kun bruge skriveredskaber og papir til udregninger. Lommeregner, computer og formelsamling er ikke tilladt.'
const AIDS =
  'Du må bruge de hjælpemidler, du plejer at bruge i matematik, fx lommeregner, regneark, dynamisk geometriprogram og formelsamling. Chatbots og andre tekstgenererende AI-værktøjer er ikke tilladt.'

export const EXAM_FORMATS: Record<ExamKind, { label: string; level: string; short: string; sections: Omit<ExamSection, 'count'>[] }> = {
  fp9: {
    label: 'Terminsprøve i matematik, 9. klasse',
    short: 'FP9-format: 1 time uden hjælpemidler + 3 timer med hjælpemidler',
    level: '9',
    sections: [
      { title: 'Del 1 · Uden hjælpemidler', aids: false, minutes: 60, note: NO_AIDS },
      { title: 'Del 2 · Med hjælpemidler', aids: true, minutes: 180, note: AIDS },
    ],
  },
  fp10: {
    label: 'Terminsprøve i skriftlig matematik, 10. klasse',
    short: 'FP10-format: 4 timer med hjælpemidler',
    level: '10',
    sections: [{ title: 'Skriftlig matematik · Med hjælpemidler', aids: true, minutes: 240, note: AIDS }],
  },
  aar8: {
    label: 'Årsprøve i matematik, 8. klasse',
    short: 'Som FP9, kortere: 45 min uden + 2 timer med hjælpemidler',
    level: '8',
    sections: [
      { title: 'Del 1 · Uden hjælpemidler', aids: false, minutes: 45, note: NO_AIDS },
      { title: 'Del 2 · Med hjælpemidler', aids: true, minutes: 120, note: AIDS },
    ],
  },
  aar7: {
    label: 'Årsprøve i matematik, 7. klasse',
    short: 'Som FP9, kortere: 30 min uden + 1½ time med hjælpemidler',
    level: '7',
    sections: [
      { title: 'Del 1 · Uden hjælpemidler', aids: false, minutes: 30, note: NO_AIDS },
      { title: 'Del 2 · Med hjælpemidler', aids: true, minutes: 90, note: AIDS },
    ],
  },
}

/** Tasks that suit the part without aids: fairly short, not the hardest, and no calculus. */
export const suitsNoAids = (t: Task) =>
  t.difficulty !== 'Svær' && estMinutes(t) <= 20 && t.area !== 'Funktioner og infinitesimalregning'

export interface ExamDraft {
  kind: ExamKind
  sections: { section: Omit<ExamSection, 'count'>; tasks: Task[]; minutes: number }[]
}

/**
 * Picks tasks for each part, spread over the four areas (round robin), until the part's time is
 * about full. Tasks already used in the exam are not picked again.
 */
export function buildExam(bank: Task[], kind: ExamKind, rand: () => number = Math.random): ExamDraft {
  const format = EXAM_FORMATS[kind]
  const onLevel = bank.filter((t) => matchesLevel(t, format.level))
  const used = new Set<string>()
  const sections = format.sections.map((section) => {
    const pool = onLevel.filter((t) => !used.has(t.id) && (section.aids ? true : suitsNoAids(t)))
    const tasks = fillSection(pool, section, rand)
    tasks.forEach((t) => used.add(t.id))
    return { section, tasks, minutes: tasks.reduce((m, t) => m + estMinutes(t), 0) }
  })
  return { kind, sections }
}

function fillSection(pool: Task[], section: Omit<ExamSection, 'count'>, rand: () => number): Task[] {
  const score = (t: Task) =>
    (t.verified?.length && t.verified.every(Boolean) ? 2 : 0) +
    (section.aids ? DIFFICULTIES.indexOf(t.difficulty) * 0.8 : -estMinutes(t) / 6) +
    Math.min(2, t.usedCount ?? 0) * 0.3 +
    rand() * 2
  const byArea = AREAS.map((a) => pool.filter((t) => t.area === a).sort((x, y) => score(y) - score(x)))
  const picked: Task[] = []
  let minutes = 0
  let progress = true
  while (progress && minutes < section.minutes - 4) {
    progress = false
    for (const list of byArea) {
      const i = list.findIndex((t) => minutes + estMinutes(t) <= section.minutes + 4)
      if (i < 0) continue
      const [t] = list.splice(i, 1)
      picked.push(t)
      minutes += estMinutes(t)
      progress = true
      if (minutes >= section.minutes - 4) break
    }
  }
  // easiest first inside each part, like the official tests
  return picked.sort((a, b) => DIFFICULTIES.indexOf(a.difficulty) - DIFFICULTIES.indexOf(b.difficulty))
}

/** A different task for the same slot: same area if possible, and same suitability for the part. */
export function swapCandidate(bank: Task[], draft: ExamDraft, si: number, task: Task, rand: () => number = Math.random): Task | null {
  const format = EXAM_FORMATS[draft.kind]
  const section = draft.sections[si].section
  const used = new Set(draft.sections.flatMap((s) => s.tasks.map((t) => t.id)))
  const ok = bank.filter((t) => matchesLevel(t, format.level) && !used.has(t.id) && (section.aids || suitsNoAids(t)))
  const same = ok.filter((t) => t.area === task.area)
  const list = same.length ? same : ok
  return list.length ? list[Math.floor(rand() * list.length)] : null
}

export function examInfo(draft: ExamDraft): ExamInfo {
  return {
    kind: draft.kind,
    label: EXAM_FORMATS[draft.kind].label,
    sections: draft.sections.map((s) => ({ ...s.section, count: s.tasks.length })),
  }
}

/** For each section: the index of its first task in the set, and the points it carries. */
export function sectionRanges(info: ExamInfo, tasks: { parts: { points: number }[] }[]) {
  let start = 0
  return info.sections.map((s) => {
    const r = { ...s, start, end: start + s.count, points: tasks.slice(start, start + s.count).reduce((p, t) => p + t.parts.reduce((q, x) => q + x.points, 0), 0) }
    start += s.count
    return r
  })
}
