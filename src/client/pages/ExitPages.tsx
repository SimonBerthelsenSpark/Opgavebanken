import QRCode from 'qrcode'
import { useEffect, useMemo, useState } from 'react'
import { levelTopics } from '../../shared/course'
import { type ExitPick, parseAnswer, pickExit, questionOf, score } from '../../shared/exit'
import { LEVELS, levelOf } from '../../shared/levels'
import { navigate } from '../App'
import { FigureView, MathText } from '../components'
import { createExit, loadExit, setExitOpen, submitExitAnswer, useExit, useExitAnswers, useExitKey, useMyExits, useTasks } from '../store'
import { prefillGeneration } from './GeneratePage'

export const exitUrl = (token: string) => `${location.origin}/exit/${token}`

/** Teacher: choose three short questions and start the exit ticket. */
export function ExitSetup({ uid, preferred }: { uid: string; preferred?: string }) {
  const { tasks } = useTasks(uid)
  const [level, setLevel] = useState(preferred ?? '5')
  const [topic, setTopic] = useState('')
  const [picks, setPicks] = useState<ExitPick[] | null>(null)
  const [busy, setBusy] = useState(false)
  const recent = useMyExits(uid)
  const topics = useMemo(() => levelTopics(level), [level])
  const bank = tasks ?? []

  const start = async () => {
    if (!picks?.length || busy) return
    setBusy(true)
    try {
      const title = `Exit ticket · ${topic || 'Blandet'} · ${levelOf(level).label}`
      const token = await createExit(
        uid,
        { title, questions: picks.map(questionOf) },
        { values: picks.map((p) => p.task.parts[p.part].check.value as number), answers: picks.map((p) => p.task.parts[p.part].answer), taskIds: picks.map((p) => p.task.id) },
      )
      navigate(`/tavle/exit/${token}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="lead">
        Tre korte spørgsmål til sidst i timen. Eleverne svarer på telefonen via en QR-kode, svarene rettes automatisk, og du ser på
        to minutter, hvor klassen er.
      </p>
      <section className="panel sub-form" aria-label="Exit ticket">
        <label className="field">
          <span className="field-label">Klassetrin</span>
          <select aria-label="Klassetrin" value={level} onChange={(e) => (setLevel(e.target.value), setTopic(''), setPicks(null))}>
            {LEVELS.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Emne</span>
          <select aria-label="Emne" value={topic} onChange={(e) => (setTopic(e.target.value), setPicks(null))}>
            <option value="">Blandet</option>
            {topics.map((t) => (
              <option key={t.topic} value={t.topic}>
                {t.topic}
              </option>
            ))}
          </select>
        </label>
        <div className="actions wide">
          <button type="button" className="btn primary" disabled={!tasks} onClick={() => setPicks(pickExit(bank, level, topic))}>
            {picks ? 'Find andre spørgsmål' : 'Find spørgsmål'}
          </button>
        </div>
      </section>

      {picks && (
        <section className="panel" aria-label="Spørgsmålene">
          {picks.length < 3 && (
            <p className="notice attention">
              Banken har kun {picks.length} {picks.length === 1 ? 'opgave' : 'opgaver'} med et talsvar {topic ? `om ${topic.toLowerCase()} ` : ''}på {levelOf(level).label}.{' '}
              <button
                type="button"
                className="linklike"
                onClick={() => {
                  prefillGeneration(level, topic || 'mixed:all', 6)
                  navigate('/generer')
                }}
              >
                Generér flere opgaver
              </button>
            </p>
          )}
          <ol className="exit-setup-list">
            {picks.map((p, i) => {
              const q = questionOf(p)
              return (
                <li key={p.task.id}>
                  <div className="exit-q">
                    <MathText text={q.text} />
                    <p className="muted small">
                      Svar: <MathText text={p.task.parts[p.part].answer} />
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn ghost xs"
                    onClick={() => {
                      const used = new Set(picks.map((x) => x.task.id))
                      const other = pickExit(bank.filter((t) => !used.has(t.id)), level, topic, 1)[0]
                      if (other) setPicks(picks.map((x, j) => (j === i ? other : x)))
                    }}
                  >
                    Byt
                  </button>
                </li>
              )
            })}
          </ol>
          <div className="actions">
            <button type="button" className="btn primary" disabled={busy || !picks.length} onClick={start}>
              ▶ Start exit ticket på tavlen
            </button>
          </div>
        </section>
      )}

      {recent && recent.length > 0 && (
        <section className="panel" aria-label="Tidligere exit tickets">
          <h2>Tidligere exit tickets</h2>
          <ul className="plain-list">
            {recent.map((r) => (
              <li key={r.token}>
                <button type="button" className="link title" onClick={() => navigate(`/tavle/exit/${r.token}`)}>
                  {r.title}
                </button>{' '}
                <span className="muted small">{new Date(r.createdAt).toLocaleString('da-DK', { dateStyle: 'short', timeStyle: 'short' })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

/** Board: QR code, the questions, live count; then the results. */
export function ExitBoard({ uid, token }: { uid: string; token: string }) {
  const ticket = useExit(token)
  const key = useExitKey(uid, token)
  const answers = useExitAnswers(token)
  const [qr, setQr] = useState('')
  const [show, setShow] = useState(false)
  useEffect(() => {
    QRCode.toDataURL(exitUrl(token), { margin: 1, width: 640, errorCorrectionLevel: 'M' }).then(setQr)
  }, [token])
  if (ticket === undefined || key === undefined) return <div className="board"><p className="board-msg">Henter …</p></div>
  if (!ticket || !key) return <div className="board"><p className="board-msg">Exit ticket findes ikke.</p></div>
  const result = score(answers, key)

  return (
    <div className="board">
      <header className="board-bar">
        <button type="button" className="btn ghost sm" onClick={() => navigate('/timen?exit')}>
          ← Tilbage
        </button>
        <span className="board-title">{ticket.title}</span>
        <span className="exit-count" aria-live="polite">
          <strong className="num">{answers.length}</strong> {answers.length === 1 ? 'svar' : 'svar'}
        </span>
        {ticket.open ? (
          <button type="button" className="btn ghost sm" onClick={() => setExitOpen(token, false)}>
            Luk for svar
          </button>
        ) : (
          <button type="button" className="btn ghost sm" onClick={() => setExitOpen(token, true)}>
            Åbn for svar igen
          </button>
        )}
        <button type="button" className={`btn sm ${show ? 'ghost' : 'primary'}`} onClick={() => setShow((s) => !s)}>
          {show ? 'Vis spørgsmålene' : 'Vis resultatet'}
        </button>
      </header>
      <main className="board-body">
        {!show ? (
          <div className="exit-board">
            <div className="exit-qr">
              {qr && <img src={qr} alt="QR-kode til exit ticket" />}
              <p className="exit-url">{exitUrl(token).replace(/^https?:\/\//, '')}</p>
              <p className="muted">Scan koden, skriv dine initialer eller dit nummer, og svar på spørgsmålene.</p>
            </div>
            <ol className="exit-questions">
              {ticket.questions.map((q, i) => (
                <li key={i}>
                  <MathText text={q.text} />
                  {q.figure && <FigureView figure={q.figure} maxWidth={420} maxHeight={260} />}
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <div className="exit-results">
            {result.perQuestion.map((r, i) => (
              <div key={i} className="exit-bar-row">
                <span className="exit-bar-label">Spørgsmål {i + 1}</span>
                <span className="exit-bar">
                  <span className={`exit-bar-fill${r.share < 0.5 ? ' low' : ''}`} style={{ width: `${Math.round(r.share * 100)}%` }} />
                </span>
                <span className="num exit-bar-num">
                  {r.right} af {r.total} rigtige
                </span>
                <span className="exit-key muted">
                  Svar: <MathText text={key.answers[i]} />
                </span>
              </div>
            ))}
            {result.students.length > 0 && (
              <table className="exit-table">
                <thead>
                  <tr>
                    <th>Elev</th>
                    {key.values.map((_, i) => (
                      <th key={i}>{i + 1}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.students.map((s, i) => (
                    <tr key={i}>
                      <td>{s.alias}</td>
                      {s.marks.map((m, j) => (
                        <td key={j} className={m ? 'ok' : 'no'} title={answers[i].values[j] || '(tomt)'}>
                          {m ? '✓' : '✗'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {!answers.length && <p className="board-msg">Ingen svar endnu.</p>}
          </div>
        )}
      </main>
    </div>
  )
}

/** Students: answer without logging in. */
export function ExitStudentPage({ token }: { token: string }) {
  const [ticket, setTicket] = useState<Awaited<ReturnType<typeof loadExit>> | undefined>(undefined)
  const [alias, setAlias] = useState('')
  const [values, setValues] = useState<string[]>([])
  const [sent, setSent] = useState(() => {
    try {
      return localStorage.getItem(`exit-${token}`) === '1'
    } catch {
      return false
    }
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    loadExit(token).then((t) => {
      setTicket(t)
      if (t) setValues(t.questions.map(() => ''))
    })
  }, [token])

  if (ticket === undefined) return <main className="exit-student"><p>Henter …</p></main>
  if (!ticket) return <main className="exit-student"><p>Exit ticket findes ikke. Tjek linket.</p></main>
  if (sent)
    return (
      <main className="exit-student">
        <h1>Tak!</h1>
        <p>Dit svar er sendt. Din lærer viser resultatet på tavlen.</p>
      </main>
    )

  const send = async () => {
    if (!alias.trim()) return setError('Skriv dine initialer eller dit nummer.')
    setBusy(true)
    setError(null)
    try {
      await submitExitAnswer(token, { alias: alias.trim().slice(0, 30), values: values.map((v) => v.trim().slice(0, 40)) })
      try {
        localStorage.setItem(`exit-${token}`, '1')
      } catch {
        /* private mode */
      }
      setSent(true)
    } catch {
      setError('Svaret kunne ikke sendes. Måske har læreren lukket for svar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="exit-student">
      <p className="wordmark">
        <span className="marking">Opgave</span>banken
      </p>
      <h1>{ticket.title.replace(/^Exit ticket · /, '')}</h1>
      {!ticket.open && <p className="notice attention">Læreren har lukket for svar.</p>}
      <label className="field">
        <span className="field-label">Dine initialer eller dit nummer</span>
        <input value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={30} autoComplete="off" placeholder="fx AH eller 12" />
      </label>
      <ol className="exit-student-list">
        {ticket.questions.map((q, i) => {
          const v = values[i] ?? ''
          const unreadable = v.trim() !== '' && parseAnswer(v) == null
          return (
            <li key={i}>
              <MathText text={q.text} />
              {q.figure && <FigureView figure={q.figure} maxWidth={340} maxHeight={220} />}
              <label className="exit-answer">
                <input
                  inputMode="decimal"
                  aria-label={`Svar på spørgsmål ${i + 1}`}
                  value={v}
                  onChange={(e) => setValues(values.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder="Dit svar (et tal)"
                />
                {q.unit && <span>{q.unit}</span>}
              </label>
              {unreadable && <span className="hint">Skriv svaret som et tal, fx 12,5.</span>}
            </li>
          )
        })}
      </ol>
      {error && <p className="error">{error}</p>}
      <button type="button" className="btn primary wide" disabled={busy || !ticket.open} onClick={send}>
        {busy ? 'Sender …' : 'Send svar'}
      </button>
    </main>
  )
}
