import { useState } from 'react'
import { estMinutes, type Task, taskPoints } from '../../shared/domain'
import { buildExam, EXAM_FORMATS, type ExamDraft, examInfo, type ExamKind, swapCandidate } from '../../shared/exam'
import { levelOf } from '../../shared/levels'
import { navigate } from '../App'
import { DifficultyBadge } from '../components'
import { saveSet, useTasks } from '../store'
import { prefillGeneration } from './GeneratePage'

const NO_AIDS_REQUEST =
  'Korte opgaver til prøven uden hjælpemidler: regning uden lommeregner med brøker, decimaltal, procent, potenser, ligninger, enheder, overslag og aflæsning af figurer og diagrammer. Højst 2 delspørgsmål pr. opgave.'

const KINDS: ExamKind[] = ['fp9', 'fp10', 'aar8', 'aar7']
const hm = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} t${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`)

/** Put together a whole exam in the official format from the bank. */
export function ExamPage({ uid, preferred }: { uid: string; preferred?: string }) {
  const { tasks } = useTasks(uid)
  const [kind, setKind] = useState<ExamKind>(preferred === '7' ? 'aar7' : preferred === '8' ? 'aar8' : 'fp9')
  const [draft, setDraft] = useState<ExamDraft | null>(null)
  const [title, setTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bank = tasks ?? []
  const format = EXAM_FORMATS[kind]

  const compose = () => {
    setDraft(buildExam(bank, kind))
    setTitle(format.label)
  }

  const update = (si: number, fn: (list: Task[]) => Task[]) =>
    setDraft((d) =>
      d && {
        ...d,
        sections: d.sections.map((s, i) => {
          if (i !== si) return s
          const list = fn(s.tasks)
          return { ...s, tasks: list, minutes: list.reduce((m, t) => m + estMinutes(t), 0) }
        }),
      },
    )

  const save = async () => {
    if (!draft || saving) return
    const all = draft.sections.flatMap((s) => s.tasks)
    if (!all.length) return
    setSaving(true)
    setError(null)
    try {
      const id = await saveSet(uid, title.trim() || format.label, all, { exam: examInfo(draft) })
      navigate(`/saet/${id}`)
    } catch (e) {
      console.error(e)
      setError('Prøven kunne ikke gemmes. Prøv igen.')
      setSaving(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Prøver</h1>
      </div>
      <p className="lead">
        Sammensæt en hel terminsprøve eller årsprøve i samme format som Folkeskolens prøver, med opgaver fra banken. Du får
        opgavesæt med forside, rettevejledning og pointtabel som ved alle andre sæt.
      </p>

      <section className="panel exam-kinds" aria-label="Prøveformat">
        {KINDS.map((k) => (
          <label key={k} className={`exam-kind${kind === k ? ' on' : ''}`}>
            <input
              type="radio"
              name="kind"
              value={k}
              checked={kind === k}
              onChange={() => {
                setKind(k)
                setDraft(null)
              }}
            />
            <strong>{EXAM_FORMATS[k].label}</strong>
            <span className="muted small">{EXAM_FORMATS[k].short}</span>
            <span className="muted small">Opgaver fra {levelOf(EXAM_FORMATS[k].level).label}</span>
          </label>
        ))}
        <div className="actions">
          <button type="button" className="btn primary" disabled={!tasks} onClick={compose}>
            {draft ? 'Sammensæt en ny prøve' : 'Sammensæt prøven'}
          </button>
        </div>
      </section>

      {draft && (
        <>
          {draft.sections.map((s, si) => {
            const short = s.minutes < s.section.minutes * 0.75
            return (
              <section key={si} className="panel exam-section" aria-label={s.section.title}>
                <div className="exam-section-head">
                  <h2>{s.section.title}</h2>
                  <span className={`exam-time${short ? ' short' : ''}`}>
                    {hm(s.minutes)} af {hm(s.section.minutes)} · {s.tasks.reduce((p, t) => p + taskPoints(t), 0)} point
                  </span>
                </div>
                <p className="muted small">{s.section.note}</p>
                {short && (
                  <p className="notice attention">
                    Banken har for få {s.section.aids ? '' : 'korte '}opgaver på {levelOf(format.level).label} til at fylde delen ud.{' '}
                    <button
                      type="button"
                      className="linklike"
                      onClick={() => {
                        if (s.section.aids) prefillGeneration(format.level, 'mixed:all', 10)
                        else prefillGeneration(format.level, 'custom', 12, NO_AIDS_REQUEST, 'Blandet')
                        navigate('/generer')
                      }}
                    >
                      {s.section.aids ? 'Generér flere opgaver' : 'Generér korte opgaver uden hjælpemidler'}
                    </button>{' '}
                    og sammensæt prøven igen, eller gem den kortere prøve.
                  </p>
                )}
                <ol className="exam-list">
                  {s.tasks.map((t, ti) => (
                    <li key={t.id}>
                      <span className="exam-task">
                        <strong>{t.title}</strong>
                        <span className="muted small">
                          {t.area} · {t.topic}
                        </span>
                      </span>
                      <DifficultyBadge d={t.difficulty} />
                      <span className="num muted small nowrap">
                        {taskPoints(t)} p · {estMinutes(t)} min
                      </span>
                      <span className="exam-actions">
                        <button type="button" className="btn ghost xs" disabled={ti === 0} onClick={() => update(si, (l) => move(l, ti, -1))} aria-label="Flyt op">
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn ghost xs"
                          disabled={ti === s.tasks.length - 1}
                          onClick={() => update(si, (l) => move(l, ti, 1))}
                          aria-label="Flyt ned"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="btn ghost xs"
                          title="Byt med en anden opgave fra samme område"
                          onClick={() => {
                            const other = swapCandidate(bank, draft, si, t)
                            if (other) update(si, (l) => l.map((x) => (x.id === t.id ? other : x)))
                          }}
                        >
                          Byt
                        </button>
                        <button type="button" className="btn ghost xs danger" onClick={() => update(si, (l) => l.filter((x) => x.id !== t.id))}>
                          Fjern
                        </button>
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            )
          })}
          <section className="panel">
            <label className="field">
              <span className="field-label">Titel på prøven</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
            </label>
            {error && <p className="notice attention">{error}</p>}
            <div className="actions">
              <button type="button" className="btn primary" disabled={saving || !draft.sections.some((s) => s.tasks.length)} onClick={save}>
                {saving ? 'Gemmer …' : 'Gem prøven'}
              </button>
            </div>
          </section>
        </>
      )}
    </>
  )
}

function move<T>(list: T[], i: number, d: number): T[] {
  const a = list.slice()
  const [x] = a.splice(i, 1)
  a.splice(i + d, 0, x)
  return a
}
