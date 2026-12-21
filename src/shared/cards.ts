import { z } from 'zod'
import { agrees, answerMentions, evaluate, formatDa } from './calc'
import { AREAS, figureSchema, type Issue, niveauSchema } from './domain'
import { figureProblems } from './figure'
import { normalizeMath } from './mathtext'
import { NO_VISUAL, visualProblems, visualSchema } from './visuals'

/**
 * Tankekort: one topic on one A4 page for the students. A short definition in the middle, a few
 * boxes with rules and worked examples, typical mistakes, and a couple of "prøv selv" questions.
 * Every number in an example or answer that has a check is recomputed in code.
 */

const checkSchema = z.object({
  expression: z.string().max(200),
  value: z.number().nullable(),
  unit: z.string().max(20),
})

export const cardBoxSchema = z.object({
  heading: z.string().trim().min(1).max(60),
  text: z.string().trim().min(1).max(400),
  /** A worked example; may be empty. */
  example: z.string().max(300),
  check: checkSchema,
  /** A small exact drawing (fraction pie, box with measures, angle, …); older cards have none. */
  visual: visualSchema.default(NO_VISUAL),
})

export const cardContentSchema = z.object({
  title: z.string().trim().min(1).max(60),
  definition: z.string().trim().min(1).max(300),
  keywords: z.array(z.string().trim().min(1).max(30)).max(8),
  boxes: z.array(cardBoxSchema).min(3).max(6),
  pitfalls: z.array(z.string().trim().min(1).max(200)).min(1).max(3),
  tryIt: z
    .array(
      z.object({
        question: z.string().trim().min(1).max(300),
        answer: z.string().trim().min(1).max(120),
        check: checkSchema,
      }),
    )
    .min(1)
    .max(3),
  figure: figureSchema.nullable(),
})
export type CardContent = z.infer<typeof cardContentSchema>

export interface Card extends CardContent {
  id: string
  grade: number
  niveau?: 'A' | 'B' | 'C' | null
  area: string
  topic: string
  ownerUid: string
  createdAt: number
  /** Number of examples and answers that were recomputed with code and agreed. */
  checked: number
  usedCount?: number
}

export const cardRequestSchema = z.object({
  grade: z.number().int().min(1).max(12),
  niveau: niveauSchema,
  area: z.enum(AREAS),
  topic: z.string().trim().min(2).max(60),
  progression: z.string().max(4000).default(''),
  requestId: z.string().min(8).max(80),
})
export type CardRequest = z.infer<typeof cardRequestSchema>

/** Recomputes every example and answer that has a calculation, and checks the figure. */
export function checkCard(card: CardContent): { issues: Issue[]; checked: number } {
  const issues: Issue[] = []
  let checked = 0
  const one = (where: string, text: string, c: z.infer<typeof checkSchema>) => {
    const expr = c.expression.trim()
    if (!expr) return
    try {
      const computed = evaluate(expr)
      if (c.value === null) issues.push({ level: 'error', message: `${where}: regneudtrykket mangler en værdi at sammenligne med.` })
      else if (!agrees(computed, c.value))
        issues.push({ level: 'error', message: `${where}: ${expr} giver ${formatDa(computed)}, men værdien er ${formatDa(c.value)}.` })
      else if (!answerMentions(text, c.value)) issues.push({ level: 'error', message: `${where}: teksten nævner ikke resultatet ${formatDa(c.value)}.` })
      else {
        const unit = normalizeMath(c.unit.trim())
        if (unit && !normalizeMath(text).replace(/\s/g, '').includes(unit.replace(/\s/g, '')))
          issues.push({ level: 'error', message: `${where}: enheden ${unit} mangler.` })
        else checked++
      }
    } catch (e) {
      issues.push({ level: 'error', message: `${where}: "${expr}" kunne ikke beregnes: ${(e as Error).message}` })
    }
  }
  card.boxes.forEach((b, i) => {
    if (b.check.expression.trim() && !b.example.trim()) issues.push({ level: 'error', message: `Felt ${i + 1}: der er en beregning, men intet eksempel.` })
    else one(`Felt ${i + 1} ("${b.heading}")`, b.example, b.check)
    for (const p of visualProblems(b.visual ?? NO_VISUAL)) issues.push({ level: 'error', message: `Felt ${i + 1}: ${p}` })
  })
  card.tryIt.forEach((t, i) => one(`Prøv selv ${i + 1}`, t.answer, t.check))
  if (card.figure) for (const p of figureProblems(card.figure)) issues.push({ level: 'error', message: `Figuren: ${p}` })
  return { issues, checked }
}

const fold = (s: string) => s.toLocaleLowerCase('da').trim()

/** The newest tankekort for a level and topic (topics match loosely, like the course plan). */
export function findCard<T extends Pick<Card, 'grade' | 'niveau' | 'topic' | 'createdAt'>>(cards: T[], level: string, topic: string): T | undefined {
  const t = fold(topic)
  return cards
    .filter((c) => levelKeyOf(c) === level)
    .filter((c) => {
      const x = fold(c.topic)
      return x === t || x.includes(t) || t.includes(x)
    })
    .sort((a, b) => b.createdAt - a.createdAt)[0]
}

const levelKeyOf = (c: { grade: number; niveau?: string | null }) => `${c.grade}${c.niveau ?? ''}`

/** The box from a topic's tankekort to put on a task sheet as "Husk": preferably one with a drawing. */
export function rememberBox(card: Pick<CardContent, 'boxes'> | undefined) {
  if (!card?.boxes.length) return undefined
  const b = card.boxes.find((x) => x.visual && x.visual.kind !== 'none') ?? card.boxes[0]
  return { heading: b.heading, text: b.text, example: b.example, visual: b.visual }
}
