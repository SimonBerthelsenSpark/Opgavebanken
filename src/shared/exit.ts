import type { Figure, Task } from './domain'
import { levelKey } from './levels'

/**
 * Exit ticket: a few short questions at the end of a lesson. Students answer on their phones via a
 * QR code without logging in; answers are numbers, so they are marked automatically. The questions
 * are public (exits/{token}); the answers to them are kept with the teacher (users/{uid}/exits/{token}).
 */
export interface ExitQuestion {
  text: string
  figure: Figure | null
  unit: string
}

export interface ExitTicket {
  ownerUid: string
  title: string
  questions: ExitQuestion[]
  createdAt: number
  open: boolean
}

/** The teacher's private part: the right answers. */
export interface ExitKey {
  token: string
  title: string
  createdAt: number
  values: number[]
  answers: string[]
  taskIds: string[]
}

export interface ExitAnswer {
  alias: string
  values: string[]
  at: number
}

export interface ExitPick {
  task: Task
  part: number
}

const fold = (s: string) => s.toLocaleLowerCase('da').trim()

/** Parts with a numeric answer that a student can give without the earlier parts: the first part of short tasks. */
export function exitCandidates(bank: Task[], level: string, topic: string): ExitPick[] {
  const t0 = fold(topic)
  return bank
    .filter((t) => levelKey(t) === level && t.difficulty !== 'Svær')
    .filter((t) => !topic || fold(t.topic).includes(t0) || t0.includes(fold(t.topic)))
    .filter((t) => t.parts[0]?.check?.value != null && Number.isFinite(t.parts[0].check.value))
    // only when the written answer starts with the same number as the key, so marking matches the answer shown
    .filter((t) => isRight(t.parts[0].answer.replace(/^[^\d−-]*/, ''), t.parts[0].check.value as number))
    .map((task) => ({ task, part: 0 }))
}

export function pickExit(bank: Task[], level: string, topic: string, n = 3, rand: () => number = Math.random): ExitPick[] {
  const pool = exitCandidates(bank, level, topic)
  // shortest tasks first, with some variation
  const scored = pool.map((p) => ({ p, s: p.task.parts.length + (p.task.intro.length > 300 ? 2 : 0) + rand() * 1.5 }))
  return scored
    .sort((a, b) => a.s - b.s)
    .slice(0, n)
    .map((x) => x.p)
}

export function questionOf(p: ExitPick): ExitQuestion {
  const part = p.task.parts[p.part]
  const text = [p.task.intro.trim(), part.question.trim()].filter(Boolean).join('\n\n')
  return { text, figure: p.task.figure ?? null, unit: part.check.unit ?? '' }
}

/**
 * Reads a student's answer as a number: Danish decimal comma, thousands separators, a unit or %
 * after the number, and simple fractions like 3/4 or 1 1/2.
 */
export function parseAnswer(raw: string): number | null {
  let s = raw.trim().replace(/−/g, '-')
  if (!s) return null
  const mixed = /^(-?\d+)\s+(\d+)\s*\/\s*(\d+)/.exec(s)
  if (mixed) {
    const w = Number(mixed[1])
    const f = Number(mixed[2]) / Number(mixed[3])
    return w < 0 ? w - f : w + f
  }
  const frac = /^(-?\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/.exec(s)
  if (frac) {
    const d = Number(frac[2].replace(',', '.'))
    return d ? Number(frac[1].replace(',', '.')) / d : null
  }
  s = s.replace(/(\d)[ .](?=\d{3}\b)/g, '$1') // 12 500 or 12.500
  const m = /^-?\d+(?:,\d+)?|^-?\d*\.\d+|^-?\d+/.exec(s)
  if (!m) return null
  const v = Number(m[0].replace(',', '.'))
  return Number.isFinite(v) ? v : null
}

/** Right if it is within 1 % (or 0.01 for small values) of the key. */
export function isRight(raw: string, value: number): boolean {
  const v = parseAnswer(raw)
  if (v == null) return false
  return Math.abs(v - value) <= Math.max(0.01, Math.abs(value) * 0.01)
}

export function score(answers: ExitAnswer[], key: Pick<ExitKey, 'values'>) {
  const perQuestion = key.values.map((value, i) => {
    const right = answers.filter((a) => isRight(a.values[i] ?? '', value)).length
    return { right, total: answers.length, share: answers.length ? right / answers.length : 0 }
  })
  const students = answers.map((a) => ({ alias: a.alias, marks: key.values.map((v, i) => isRight(a.values[i] ?? '', v)) }))
  return { perQuestion, students }
}
