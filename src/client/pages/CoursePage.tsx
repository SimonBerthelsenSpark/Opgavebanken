import { CardButton } from '../Cards'
import { useEffect, useMemo, useState } from 'react'
import { pickRandom } from '../../shared/bank'
import { blockWeeks, buildCourse, type CourseBlock, type CoursePlan, levelTopics, PERIODS, type PeriodKey, tasksForBlock } from '../../shared/course'
import { DEFAULT_PROGRESSION } from '../../shared/progression'
import { LEVELS, levelOf } from '../../shared/levels'
import { navigate } from '../App'
import { KEYS, type SetDraft, writeSession } from '../session'
import { deleteCoursePlan, saveCoursePlan, useCoursePlan, useProgression, useTasks } from '../store'
import { prefillGeneration } from './GeneratePage'

const EXAM_LEVELS = new Set(['7', '8', '9'])

/** Forløb og årsplan: the year week by week, with a task set for each topic. */
export function CoursePage({ uid, preferred }: { uid: string; preferred?: string }) {
  const [level, setLevel] = useState(preferred ?? '5')
  const [period, setPeriod] = useState<PeriodKey>('year')
  const saved = useCoursePlan(uid, level)
  const { tasks } = useTasks(uid)
  const { progression } = useProgression(uid)
  const [plan, setPlan] = useState<CoursePlan | null>(null)
  const [dirty, setDirty] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  // show the saved plan for the level, if there is one
  useEffect(() => {
    if (saved === undefined) return
    setPlan(saved)
    if (saved) setPeriod(saved.period)
    setDirty(false)
  }, [saved, level])

  const change = (fn: (blocks: CourseBlock[]) => CourseBlock[]) => {
    setPlan((p) => p && { ...p, blocks: fn(p.blocks) })
    setDirty(true)
    setStatus(null)
  }
  const weeks = plan ? blockWeeks(plan) : []
  const total = plan?.blocks.reduce((s, b) => s + b.weeks, 0) ?? 0
  const bank = tasks ?? []
  const allTopics = useMemo(() => levelTopics(level), [level])
  const goals = { ...DEFAULT_PROGRESSION[level], ...progression[level] }

  const makeSet = (b: CourseBlock, i: number) => {
    const found = tasksForBlock(bank, level, b)
    const picked = pickRandom(found, b.review ? 8 : 6)
    const w = weeks[i]
    const draft: SetDraft = {
      title: `${b.review ? 'Repetition' : b.topic} · ${levelOf(level).label}`,
      taskIds: picked.map((t) => t.id),
      origin: 'quick',
      note: `Fra årsplanen: ${b.topic}, uge ${w.from}${w.to !== w.from ? `–${w.to}` : ''}. ${picked.length} af ${found.length} opgaver i banken på emnet.`,
    }
    writeSession(KEYS.draft, draft)
    navigate('/saet/ny')
  }

  const save = async () => {
    if (!plan) return
    await saveCoursePlan(uid, plan)
    setDirty(false)
    setStatus('Årsplanen er gemt.')
  }

  return (
    <>
      <div className="page-head">
        <h1>Forløb og årsplan</h1>
        {plan && (
          <button type="button" className="btn ghost no-print" onClick={() => window.print()}>
            Udskriv årsplanen
          </button>
        )}
      </div>
      <p className="lead no-print">
        Få en plan for året uge for uge, bygget på emnerne for klassetrinnet og din progression. Til hvert forløb kan du lave et
        opgavesæt med ét klik, eller generere opgaver, hvis banken mangler nogle.
      </p>

      <section className="panel filters no-print" aria-label="Årsplan">
        <label className="field">
          <span className="field-label">Klassetrin</span>
          <select aria-label="Klassetrin" value={level} onChange={(e) => setLevel(e.target.value)}>
            {LEVELS.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Periode</span>
          <select aria-label="Periode" value={period} onChange={(e) => setPeriod(e.target.value as PeriodKey)}>
            {(Object.keys(PERIODS) as PeriodKey[]).map((k) => (
              <option key={k} value={k}>
                {PERIODS[k].label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            if (plan && dirty && !confirm('Lave en ny plan? Dine ændringer i den nuværende plan går tabt.')) return
            setPlan(buildCourse(level, period))
            setDirty(true)
            setStatus(null)
          }}
        >
          {plan ? 'Lav en ny plan' : 'Lav årsplan'}
        </button>
      </section>

      {saved === undefined && <p className="muted">Henter …</p>}
      {saved !== undefined && !plan && <p className="muted">Der er ingen gemt plan for {levelOf(level).label} endnu.</p>}

      {plan && (
        <>
          <h2 className="print-only">
            Årsplan i matematik · {levelOf(plan.level).label} · {PERIODS[plan.period].label}
          </h2>
          <div className="course-sum">
            <span>
              <strong>{plan.blocks.length}</strong> forløb over <strong>{total}</strong> uger · {PERIODS[plan.period].label}
            </span>
            <span className="muted small">Ferieuger er ikke trukket fra. Juster ugerne med + og −.</span>
          </div>
          <ol className="course">
            {plan.blocks.map((b, i) => {
              const found = tasksForBlock(bank, level, b)
              const w = weeks[i]
              return (
                <li key={`${b.topic}-${i}`} className={`panel course-block${b.review ? ' review' : ''}`}>
                  <div className="course-weeks">
                    <span className="field-label">Uge</span>
                    <strong className="num">
                      {w.from}
                      {w.to !== w.from && `–${w.to}`}
                    </strong>
                    <span className="course-adjust no-print">
                      <button type="button" className="btn ghost xs" aria-label="Én uge mindre" disabled={b.weeks <= 1} onClick={() => change((l) => l.map((x, j) => (j === i ? { ...x, weeks: x.weeks - 1 } : x)))}>
                        −
                      </button>
                      <span className="small">{b.weeks} uge{b.weeks === 1 ? '' : 'r'}</span>
                      <button type="button" className="btn ghost xs" aria-label="Én uge mere" onClick={() => change((l) => l.map((x, j) => (j === i ? { ...x, weeks: x.weeks + 1 } : x)))}>
                        +
                      </button>
                    </span>
                  </div>
                  <div className="course-main">
                    <h3>{b.topic}</h3>
                    {b.area && <p className="muted small">{b.area}</p>}
                    {!b.review && goals[b.area as keyof typeof goals] && <p className="small course-goal">{goals[b.area as keyof typeof goals]}</p>}
                    {b.review && (
                      <p className="small course-goal">
                        Repetition af årets emner{EXAM_LEVELS.has(level) ? ' og en prøve i samme format som Folkeskolens prøver' : ''}.
                      </p>
                    )}
                    <div className="actions no-print">
                      <span className={`badge ${found.length ? 'quiet' : 'check'}`}>{found.length} opgaver i banken</span>
                      {found.length > 0 && (
                        <button type="button" className="btn outline sm" onClick={() => makeSet(b, i)}>
                          Lav opgavesæt
                        </button>
                      )}
                      {!b.review && <CardButton level={level} topic={b.topic} />}
                      {!b.review && (
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => {
                            prefillGeneration(level, b.topic)
                            navigate('/generer')
                          }}
                        >
                          Generér opgaver
                        </button>
                      )}
                      {b.review && EXAM_LEVELS.has(level) && (
                        <button type="button" className="btn ghost sm" onClick={() => navigate('/proever')}>
                          Sammensæt prøve
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="course-order no-print">
                    <button type="button" className="btn ghost xs" aria-label="Flyt op" disabled={i === 0} onClick={() => change((l) => swap(l, i, i - 1))}>
                      ↑
                    </button>
                    <button type="button" className="btn ghost xs" aria-label="Flyt ned" disabled={i === plan.blocks.length - 1} onClick={() => change((l) => swap(l, i, i + 1))}>
                      ↓
                    </button>
                    <button type="button" className="btn ghost xs danger" aria-label="Fjern forløbet" onClick={() => change((l) => l.filter((_, j) => j !== i))}>
                      ✕
                    </button>
                  </div>
                </li>
              )
            })}
          </ol>
          <div className="panel actions no-print">
            <label className="field">
              <span className="field-label">Tilføj forløb</span>
              <select
                aria-label="Tilføj forløb"
                value=""
                onChange={(e) => {
                  const t = allTopics.find((x) => `${x.area}|${x.topic}` === e.target.value)
                  if (t) change((l) => [...l.filter((x) => !x.review), { ...t, weeks: 2 }, ...l.filter((x) => x.review)])
                }}
              >
                <option value="">Vælg et emne …</option>
                {allTopics.map((t) => (
                  <option key={`${t.area}|${t.topic}`} value={`${t.area}|${t.topic}`}>
                    {t.topic} ({t.area})
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn primary" disabled={!dirty} onClick={save}>
              Gem årsplanen
            </button>
            {saved && (
              <button
                type="button"
                className="btn ghost danger"
                onClick={async () => {
                  if (!confirm('Slette den gemte årsplan for dette klassetrin?')) return
                  await deleteCoursePlan(uid, level)
                  setPlan(null)
                }}
              >
                Slet planen
              </button>
            )}
            {status && (
              <span className="muted small" role="status">
                {status}
              </span>
            )}
            {dirty && !status && <span className="muted small">Ikke gemt endnu.</span>}
          </div>
        </>
      )}
    </>
  )
}

function swap<T>(l: T[], a: number, b: number): T[] {
  const c = l.slice()
  ;[c[a], c[b]] = [c[b], c[a]]
  return c
}
