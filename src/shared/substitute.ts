import { estMinutes, type Task } from './domain'

/** A set made for a substitute teacher: how many lessons, when, and the teacher's note. */
export interface SubstituteInfo {
  lessons: number
  minutesPerLesson: number
  date: string
  className: string
  note: string
}

export interface LessonPlan {
  lesson: number
  /** Task numbers (1-based) worked on in this lesson. */
  tasks: number[]
  minutes: number
  steps: { minutes: number; text: string }[]
}

/** Minutes for practical things at the start and end of each lesson. */
const START = 5
const END = 5

/** Time for tasks in all lessons together. */
export const workMinutes = (info: Pick<SubstituteInfo, 'lessons' | 'minutesPerLesson'>) =>
  info.lessons * Math.max(10, info.minutesPerLesson - START - END)

/**
 * Spreads the tasks over the lessons in order, so each lesson has about its share of work time.
 * A task that does not fit is carried into the next lesson.
 */
export function planLessons(tasks: Pick<Task, 'parts' | 'grade' | 'minutes'>[], info: Pick<SubstituteInfo, 'lessons' | 'minutesPerLesson'>): LessonPlan[] {
  const work = Math.max(10, info.minutesPerLesson - START - END)
  const plans: LessonPlan[] = Array.from({ length: info.lessons }, (_, i) => ({ lesson: i + 1, tasks: [], minutes: 0, steps: [] }))
  let li = 0
  tasks.forEach((t, i) => {
    const m = estMinutes(t)
    if (plans[li].minutes > 0 && plans[li].minutes + m > work + 5 && li < plans.length - 1) li++
    plans[li].tasks.push(i + 1)
    plans[li].minutes += m
  })
  for (const p of plans) {
    const range = p.tasks.length === 0 ? '' : p.tasks.length === 1 ? `opgave ${p.tasks[0]}` : `opgave ${p.tasks[0]}–${p.tasks.at(-1)}`
    const spare = work - p.minutes
    p.steps = [
      { minutes: START, text: p.lesson === 1 ? 'Tag fravær. Del opgavesættet ud, og læs opgave 1 højt sammen med klassen.' : 'Tag fravær. Eleverne fortsætter, hvor de slap.' },
      range
        ? { minutes: work, text: `Eleverne arbejder med ${range}, gerne to og to. Facit står på dette ark, hvis de spørger.` }
        : { minutes: work, text: 'Eleverne gør de opgaver færdige, de mangler, og retter dem med facit nedenfor.' },
      ...(spare > 8 && range ? [{ minutes: 0, text: 'Elever, der bliver færdige før tid, retter deres svar med facit og hjælper sidemanden.' }] : []),
      {
        minutes: END,
        text: p.lesson === info.lessons ? 'Saml opgavesættene ind, og læg dem på lærerens plads.' : 'Eleverne skriver, hvor langt de er nået, øverst på arket.',
      },
    ]
  }
  return plans
}
