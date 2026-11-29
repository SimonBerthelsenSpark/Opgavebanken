import { useMemo, useState } from 'react'
import { pickForDuration } from '../../shared/bank'
import { tasksForBlock, levelTopics } from '../../shared/course'
import { estMinutes, type Task } from '../../shared/domain'
import { LEVELS, levelKey, levelOf } from '../../shared/levels'
import { planLessons, type SubstituteInfo, workMinutes } from '../../shared/substitute'
import { navigate } from '../App'
import { DifficultyBadge } from '../components'
import { saveSet, useTasks } from '../store'
import { prefillGeneration } from './GeneratePage'

const tomorrow = () => {
  const d = new Date(Date.now() + 864e5)
  return d.toISOString().slice(0, 10)
}
const daDate = (iso: string) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('da-DK', { weekday: 'long', day: 'numeric', month: 'long' }) : '')

/** Vikarpakke: an easy set for the class and a plan the substitute can follow, made in a minute. */
export function SubstitutePage({ uid, preferred }: { uid: string; preferred?: string }) {
  const { tasks } = useTasks(uid)
  const [level, setLevel] = useState(preferred ?? '5')
  const [className, setClassName] = useState('')
  const [date, setDate] = useState(tomorrow())
  const [topic, setTopic] = useState('')
  const [lessons, setLessons] = useState(2)
  const [minutesPerLesson, setMinutes] = useState(45)
  const [note, setNote] = useState('')
  const [picked, setPicked] = useState<Task[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const topics = useMemo(() => levelTopics(level), [level])
  const bank = tasks ?? []
  const info: SubstituteInfo = { lessons, minutesPerLesson, date: daDate(date), className: className.trim(), note }
  const target = workMinutes(info)

  // the substitute does not teach new material: no hard tasks, and the class's own level
  const candidates = () => {
    const onTopic = topic ? tasksForBlock(bank, level, { area: '', topic, weeks: 1 }) : bank.filter((t) => levelKey(t) === level)
    return onTopic.filter((t) => t.difficulty !== 'Svær')
  }
  const find = () => setPicked(pickForDuration(candidates(), target).picked.sort((a, b) => (a.difficulty === b.difficulty ? 0 : a.difficulty === 'Let' ? -1 : 1)))
  const minutes = picked?.reduce((m, t) => m + estMinutes(t), 0) ?? 0
  const plan = picked ? planLessons(picked, info) : []

  const save = async () => {
    if (!picked?.length || saving) return
    setSaving(true)
    setError(null)
    try {
      const title = `Vikar · ${className.trim() || levelOf(level).label} · ${new Date(`${date}T12:00:00`).toLocaleDateString('da-DK')}`
      const id = await saveSet(uid, title, picked, { substitute: info })
      navigate(`/saet/${id}`)
    } catch (e) {
      console.error(e)
      setError('Vikarpakken kunne ikke gemmes. Prøv igen.')
      setSaving(false)
    }
  }

  return (
    <>
      <p className="lead">
        Syg i morgen? Vælg klassen og antal lektioner. Så får du et opgavesæt uden svære opgaver og et vikarark med en plan for hver
        lektion, din besked til vikaren og facit.
      </p>
      <section className="panel sub-form" aria-label="Vikarpakke">
        <label className="field">
          <span className="field-label">Klassetrin</span>
          <select
            aria-label="Klassetrin"
            value={level}
            onChange={(e) => {
              setLevel(e.target.value)
              setTopic('')
              setPicked(null)
            }}
          >
            {LEVELS.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Klasse (valgfri)</span>
          <input value={className} onChange={(e) => setClassName(e.target.value)} placeholder="fx 8.b" maxLength={20} />
        </label>
        <label className="field">
          <span className="field-label">Dato</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Emne</span>
          <select
            aria-label="Emne"
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value)
              setPicked(null)
            }}
          >
            <option value="">Repetition (blandede emner)</option>
            {topics.map((t) => (
              <option key={t.topic} value={t.topic}>
                {t.topic}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Lektioner</span>
          <select aria-label="Lektioner" value={lessons} onChange={(e) => (setLessons(Number(e.target.value)), setPicked(null))}>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Minutter pr. lektion</span>
          <select aria-label="Minutter pr. lektion" value={minutesPerLesson} onChange={(e) => (setMinutes(Number(e.target.value)), setPicked(null))}>
            {[45, 50, 60, 90].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="field wide">
          <span className="field-label">Besked til vikaren (valgfri)</span>
          <textarea
            rows={3}
            maxLength={800}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="fx: Klassen arbejder to og to. Lommeregnere ligger i skabet. Skriv ikke elevernes fulde navne her."
          />
        </label>
        <div className="actions wide">
          <button type="button" className="btn primary" disabled={!tasks} onClick={find}>
            {picked ? 'Find andre opgaver' : 'Lav vikarpakken'}
          </button>
        </div>
      </section>

      {picked && (
        <section className="panel" aria-label="Vikarpakkens indhold">
          <div className="exam-section-head">
            <h2>Opgavesættet</h2>
            <span className={`exam-time${minutes < target * 0.7 ? ' short' : ''}`}>
              ca. {minutes} min arbejde af {target} min
            </span>
          </div>
          {minutes < target * 0.7 && (
            <p className="notice attention">
              Banken har for få lette og mellemsvære opgaver {topic ? `om ${topic.toLowerCase()} ` : ''}på {levelOf(level).label}.{' '}
              <button
                type="button"
                className="linklike"
                onClick={() => {
                  prefillGeneration(level, topic || 'mixed:all', 6)
                  navigate('/generer')
                }}
              >
                Generér flere opgaver
              </button>{' '}
              eller gem den kortere pakke.
            </p>
          )}
          <ol className="exam-list">
            {picked.map((t) => (
              <li key={t.id}>
                <span className="exam-task">
                  <strong>{t.title}</strong>
                  <span className="muted small">{t.topic}</span>
                </span>
                <DifficultyBadge d={t.difficulty} />
                <span className="num muted small nowrap">{estMinutes(t)} min</span>
                <span className="exam-actions">
                  <button type="button" className="btn ghost xs danger" onClick={() => setPicked((l) => l?.filter((x) => x.id !== t.id) ?? null)}>
                    Fjern
                  </button>
                </span>
              </li>
            ))}
          </ol>
          <h2 className="sub-plan-title">Plan for vikaren</h2>
          <div className="sub-plan">
            {plan.map((p) => (
              <div key={p.lesson} className="sub-lesson">
                <h3>Lektion {p.lesson}</h3>
                <ul>
                  {p.steps.map((s, i) => (
                    <li key={i}>
                      {s.minutes > 0 && <span className="muted small">{s.minutes} min · </span>}
                      {s.text}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {error && <p className="notice attention">{error}</p>}
          <div className="actions">
            <button type="button" className="btn primary" disabled={saving || !picked.length} onClick={save}>
              {saving ? 'Gemmer …' : 'Gem vikarpakken'}
            </button>
            <span className="muted small">Du får opgavesæt, vikarark, rettevejledning og pointtabel på næste side.</span>
          </div>
        </section>
      )}
    </>
  )
}
