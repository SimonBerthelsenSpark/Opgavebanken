import { useEffect, useMemo, useState } from 'react'
import { findCard, rememberBox } from '../../shared/cards'
import { levelTopics } from '../../shared/course'
import type { SavedSet, Task } from '../../shared/domain'
import { LEVELS, levelKey, levelLabel, levelOf } from '../../shared/levels'
import { navigate } from '../App'
import { openCard } from '../Cards'
import { MathText } from '../components'
import { MindMap } from '../MindMap'
import { loadSet, useCards, useTasks } from '../store'

type Remember = ReturnType<typeof rememberBox>

/** One task in the mind-map layout: the text on top, the parts around the bubble, a "Husk" box from the tankekort. */
export function VisualTask({ task, n, of, remember, big = false }: { task: Task; n: number; of: number; remember?: Remember; big?: boolean }) {
  const boxes = task.parts.map((p, j) => ({
    heading: task.parts.length > 1 ? `Delopgave ${String.fromCharCode(97 + j)}` : 'Opgaven',
    body: (
      <p className="mm-q">
        <MathText text={p.question} />
      </p>
    ),
    lines: big ? 0 : 2,
  }))
  if (remember)
    boxes.push({
      heading: `Husk: ${remember.heading}`,
      body: (
        <>
          <p className="mm-text">
            <MathText text={remember.text} />
          </p>
          {remember.example.trim() && (
            <p className="mm-ex">
              <MathText text={remember.example} />
            </p>
          )}
        </>
      ),
      lines: 0,
      ...{ visual: remember.visual },
    })
  return (
    <MindMap
      big={big}
      title={task.title}
      label={`${levelLabel(task)} · ${task.topic} · opgave ${n} af ${of}`}
      intro={task.intro ? <MathText text={task.intro} /> : undefined}
      introFigure={task.figure}
      center={task.topic}
      boxes={boxes}
    />
  )
}

const MAX = 4

/** "Til timen" → Visuelle opgaver: a few tasks shown in the tankekort style, for print or the board. */
export function VisualTasksTab({ uid, preferred }: { uid: string; preferred?: string }) {
  const params = new URLSearchParams(location.search)
  const setId = params.get('saet')
  const { tasks } = useTasks(uid)
  const cards = useCards()
  const [set, setSet] = useState<SavedSet | null>(null)
  const [level, setLevel] = useState(preferred ?? '5')
  const [topic, setTopic] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const topics = useMemo(() => levelTopics(level), [level])

  useEffect(() => {
    if (setId) loadSet(uid, setId).then((s) => s && (setSet(s), setChosen(s.tasks.slice(0, MAX).map((t) => t.id))))
  }, [uid, setId])

  const fold = (s: string) => s.toLocaleLowerCase('da')
  // short tasks with a figure first: they suit the layout best
  const pool: Task[] = set
    ? set.tasks
    : (tasks ?? [])
        .filter((t) => levelKey(t) === level && (!topic || fold(t.topic).includes(fold(topic)) || fold(topic).includes(fold(t.topic))))
        .filter((t) => t.parts.length <= 4)
        .sort((a, b) => Number(!!b.figure) - Number(!!a.figure) || a.parts.length - b.parts.length)
        .slice(0, 12)
  // pick the first two whenever the list itself changes (level, topic, or the bank loading)
  const poolKey = pool.map((t) => t.id).join('|')
  useEffect(() => {
    if (!set) setChosen(pool.slice(0, 2).map((t) => t.id))
  }, [poolKey, set])

  const picked = chosen.map((id) => pool.find((t) => t.id === id)).filter((t): t is Task => Boolean(t))
  const remember = (t: Task) => rememberBox(cards ? findCard(cards, levelKey(t), t.topic) : undefined)
  const title = set ? `Visuelle opgaver · ${set.title}` : `Visuelle opgaver · ${topic || 'Blandet'} · ${levelOf(level).label}`

  const download = async () => {
    setBusy(true)
    try {
      const { buildVisualTasksPdf, downloadPdf } = await import('../pdf')
      downloadPdf(await buildVisualTasksPdf(title, picked.map((task) => ({ task, remember: remember(task) }))), `Opgaveark - ${title}.pdf`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="lead">
        Et par opgaver vist som tankekort: opgaven øverst, delopgaverne rundt om emnet i midten og et "Husk"-felt fra emnets
        tankekort med en tegning. Én opgave pr. side, til print eller tavlen.
      </p>
      {set ? (
        <p className="notice">
          Opgaver fra sættet <strong>{set.title}</strong>.{' '}
          <button type="button" className="linklike" onClick={() => navigate('/timen?visuel')}>
            Vælg i stedet fra banken
          </button>
        </p>
      ) : (
        <section className="panel sub-form" aria-label="Vælg opgaver">
          <label className="field">
            <span className="field-label">Klassetrin</span>
            <select aria-label="Klassetrin" value={level} onChange={(e) => (setLevel(e.target.value), setTopic(''))}>
              {LEVELS.map((l) => (
                <option key={l.key} value={l.key}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Emne</span>
            <select aria-label="Emne" value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">Alle emner</option>
              {topics.map((t) => (
                <option key={t.topic} value={t.topic}>
                  {t.topic}
                </option>
              ))}
            </select>
          </label>
        </section>
      )}

      <section className="panel" aria-label="Opgaverne">
        <h2>Vælg op til {MAX} opgaver</h2>
        {pool.length === 0 ? (
          <p className="muted">Der er ingen opgaver at vælge. Prøv et andet emne, eller generér nogle.</p>
        ) : (
          <ul className="plain-list vt-pick">
            {pool.map((t) => {
              const on = chosen.includes(t.id)
              return (
                <li key={t.id}>
                  <label className="inline">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && chosen.length >= MAX}
                      onChange={() => setChosen(on ? chosen.filter((x) => x !== t.id) : [...chosen, t.id])}
                    />
                    <strong>{t.title}</strong> <span className="muted small">{t.topic} · {t.parts.length} delopgaver</span>
                  </label>
                </li>
              )
            })}
          </ul>
        )}
        <div className="actions">
          <button type="button" className="btn primary" disabled={!picked.length || busy} onClick={download}>
            {busy ? 'Henter …' : 'Download PDF'}
          </button>
          <button
            type="button"
            className="btn outline"
            disabled={!picked.length}
            onClick={() => navigate(`/tavle/visuel?${set ? `saet=${set.id}&` : ''}ids=${picked.map((t) => encodeURIComponent(t.id)).join(',')}`)}
          >
            ▶ Vis på tavlen
          </button>
        </div>
      </section>

      {picked.map((t, i) => (
        <div key={t.id}>
          <VisualTask task={t} n={i + 1} of={picked.length} remember={remember(t)} />
          {!remember(t) && cards && (
            <p className="muted small">
              Der er intet tankekort om {t.topic.toLowerCase()} endnu, så "Husk"-feltet mangler.{' '}
              <button type="button" className="linklike" onClick={() => openCard(cards, levelKey(t), t.topic)}>
                Lav tankekortet
              </button>
            </p>
          )}
        </div>
      ))}
    </>
  )
}

/** /tavle/visuel?ids=…[&saet=…]: the sheets on the board, one at a time. */
export function VisualBoard({ uid }: { uid: string }) {
  const params = new URLSearchParams(location.search)
  const ids = (params.get('ids') ?? '').split(',').filter(Boolean).map(decodeURIComponent)
  const setId = params.get('saet')
  const { tasks } = useTasks(uid)
  const cards = useCards()
  const [set, setSet] = useState<SavedSet | null>(null)
  const [i, setI] = useState(0)
  useEffect(() => {
    if (setId) loadSet(uid, setId).then(setSet)
  }, [uid, setId])
  const source = setId ? set?.tasks : tasks
  const list = ids.map((id) => source?.find((t) => t.id === id)).filter((t): t is Task => Boolean(t))
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((x) => Math.min(list.length - 1, x + 1))
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [list.length])
  const t = list[Math.min(i, list.length - 1)]
  return (
    <div className="board">
      <header className="board-bar">
        <button type="button" className="btn ghost sm" onClick={() => history.back()}>
          ← Tilbage
        </button>
        <span className="board-title">
          Visuelle opgaver {list.length > 1 && <span className="muted">· {i + 1} af {list.length}</span>}
        </span>
        <button type="button" className="btn ghost sm" disabled={i === 0} onClick={() => setI(i - 1)}>
          ← Forrige
        </button>
        <button type="button" className="btn ghost sm" disabled={i >= list.length - 1} onClick={() => setI(i + 1)}>
          Næste →
        </button>
      </header>
      <main className="board-body">
        {t ? (
          <VisualTask task={t} n={i + 1} of={list.length} big remember={rememberBox(cards ? findCard(cards, levelKey(t), t.topic) : undefined)} />
        ) : (
          <p className="board-msg">Henter …</p>
        )}
      </main>
    </div>
  )
}
