import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { estMinutes, partLabel, type SavedSet, type Task, taskPoints } from '../../shared/domain'
import { levelLabel } from '../../shared/levels'
import { navigate } from '../App'
import { FigureView, MathText } from '../components'
import { useIllustrations } from '../illustrations'
import { loadSet, useTasks } from '../store'

/** /tavle/saet/<id>: a saved set on the board. */
export function BoardSetPage({ uid, id }: { uid: string; id: string }) {
  const [set, setSet] = useState<SavedSet | null | undefined>(undefined)
  useEffect(() => {
    loadSet(uid, id).then(setSet)
  }, [uid, id])
  if (set === undefined) return <BoardShell>Henter sættet …</BoardShell>
  if (set === null) return <BoardShell>Sættet findes ikke.</BoardShell>
  return <Board tasks={set.tasks} title={set.title} back={`/saet/${id}`} />
}

/** /tavle/opgave/<id>: one task from the bank (also used for "Dagens opgave"). */
export function BoardTaskPage({ uid, id }: { uid: string; id: string }) {
  const { tasks } = useTasks(uid)
  const task = tasks?.find((t) => t.id === id)
  if (!tasks) return <BoardShell>Henter opgaven …</BoardShell>
  if (!task) return <BoardShell>Opgaven findes ikke.</BoardShell>
  return <Board tasks={[task]} title="Dagens opgave" back="/" />
}

function BoardShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="board">
      <p className="board-msg">{children}</p>
    </div>
  )
}

type Step = { part: number; kind: 'answer' | 'solution' }

export function Board({ tasks, title, back }: { tasks: Task[]; title: string; back: string }) {
  const [i, setI] = useState(0)
  const [revealed, setRevealed] = useState(0)
  const task = tasks[Math.min(i, tasks.length - 1)]
  const { on: pictures } = useIllustrations()
  const root = useRef<HTMLDivElement>(null)

  // the answer is shown part by part: first the answer, then the worked solution
  const steps: Step[] = useMemo(() => task.parts.flatMap((_, part) => [{ part, kind: 'answer' as const }, { part, kind: 'solution' as const }]), [task])
  const shown = (part: number, kind: Step['kind']) => steps.slice(0, revealed).some((s) => s.part === part && s.kind === kind)

  const timer = useTimer(estMinutes(task) * 60)
  useEffect(() => {
    setRevealed(0)
    timer.reset(estMinutes(task) * 60)
  }, [task.id])

  const go = useCallback((d: number) => setI((x) => Math.max(0, Math.min(tasks.length - 1, x + d))), [tasks.length])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1)
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1)
      else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        setRevealed((r) => Math.min(steps.length, r + 1))
      } else if (e.key === 'Backspace') setRevealed((r) => Math.max(0, r - 1))
      else if (e.key.toLowerCase() === 't') timer.toggle()
      else if (e.key.toLowerCase() === 'f') fullscreen()
      else if (e.key === 'Escape' && !document.fullscreenElement) navigate(back)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, steps.length, timer, back])

  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void root.current?.requestFullscreen?.()
  }

  return (
    <div className="board" ref={root}>
      <header className="board-bar">
        <button type="button" className="btn ghost sm" onClick={() => navigate(back)}>
          ← Tilbage
        </button>
        <span className="board-title">
          {title}
          {tasks.length > 1 && (
            <span className="muted">
              {' '}
              · Opgave {i + 1} af {tasks.length}
            </span>
          )}
        </span>
        <div className={`board-timer${timer.left === 0 ? ' done' : ''}`} aria-live="polite">
          <span className="num">{fmt(timer.left)}</span>
          <button type="button" className="btn ghost sm" onClick={timer.toggle}>
            {timer.running ? 'Pause' : timer.left === 0 ? 'Start igen' : 'Start'}
          </button>
          <button type="button" className="btn ghost sm" onClick={() => timer.adjust(60)} title="Ét minut mere">
            +1 min
          </button>
          <button type="button" className="btn ghost sm" onClick={() => timer.reset(estMinutes(task) * 60)} title="Nulstil tiden">
            ↺
          </button>
        </div>
        <button type="button" className="btn ghost sm" onClick={fullscreen} title="Fuld skærm (F)">
          ⛶ Fuld skærm
        </button>
      </header>

      <main className="board-body">
        <h1>
          {tasks.length > 1 ? `Opgave ${i + 1}: ` : ''}
          {task.title}
        </h1>
        <p className="board-meta">
          {levelLabel(task)} · {task.topic} · {taskPoints(task)} point · ca. {estMinutes(task)} min
        </p>
        <div className="board-content">
          <div className="board-text">
            {task.intro && (
              <p className="board-intro">
                <MathText text={task.intro} />
              </p>
            )}
            <ol className="board-parts">
              {task.parts.map((p, j) => (
                <li key={j}>
                  <span className="board-label">{partLabel(tasks.length > 1 ? i + 1 : 1, j, task.parts.length) || '•'}</span>
                  <div>
                    <MathText text={p.question} />
                    {shown(j, 'answer') && (
                      <div className="board-answer">
                        <strong>Svar:</strong> <MathText text={p.answer} />
                      </div>
                    )}
                    {shown(j, 'solution') && (
                      <div className="board-solution">
                        <MathText text={p.solution} />
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>
          {(task.figure || (pictures && task.illustration)) && (
            <aside className="board-side">
              {task.figure && <FigureView figure={task.figure} maxWidth={560} maxHeight={420} />}
              {pictures && task.illustration && <img className="board-illu" src={task.illustration} alt="" />}
            </aside>
          )}
        </div>
      </main>

      <footer className="board-foot">
        <button type="button" className="btn" disabled={i === 0} onClick={() => go(-1)}>
          ← Forrige
        </button>
        <div className="board-reveal">
          <button type="button" className="btn primary" disabled={revealed >= steps.length} onClick={() => setRevealed((r) => r + 1)}>
            {revealed >= steps.length ? 'Hele løsningen vises' : nextLabel(steps[revealed], task)}
          </button>
          {revealed > 0 && (
            <button type="button" className="btn ghost" onClick={() => setRevealed(0)}>
              Skjul løsningen
            </button>
          )}
        </div>
        <button type="button" className="btn" disabled={i >= tasks.length - 1} onClick={() => go(1)}>
          Næste →
        </button>
      </footer>
      <p className="board-keys muted small">Tastatur: ← → skift opgave · mellemrum viser næste trin · T starter/stopper tiden · F fuld skærm</p>
    </div>
  )
}

function nextLabel(step: Step, task: Task) {
  const label = task.parts.length > 1 ? ` ${String.fromCharCode(97 + step.part)}` : ''
  return step.kind === 'answer' ? `Vis svar${label}` : `Vis løsning${label}`
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function useTimer(initial: number) {
  const [left, setLeft] = useState(initial)
  const [running, setRunning] = useState(false)
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setLeft((l) => (l <= 1 ? 0 : l - 1)), 1000)
    return () => clearInterval(id)
  }, [running])
  useEffect(() => {
    if (left === 0) setRunning(false)
  }, [left])
  return useMemo(
    () => ({
      left,
      running,
      toggle: () => {
        if (left === 0) setLeft(initial)
        setRunning((r) => !r || left === 0)
      },
      reset: (s: number) => {
        setRunning(false)
        setLeft(s)
      },
      adjust: (d: number) => setLeft((l) => Math.max(0, l + d)),
    }),
    [left, running, initial],
  )
}
