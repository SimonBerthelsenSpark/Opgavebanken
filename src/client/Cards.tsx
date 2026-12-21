import { useMemo, useRef, useState } from 'react'
import { isAdminEmail } from '../shared/admin'
import { type Card, type CardContent, findCard } from '../shared/cards'
import { levelTopics } from '../shared/course'
import { LEVELS, levelKey, levelLabel, levelOf } from '../shared/levels'
import { progressionContext } from '../shared/progression'
import { makeCard, newRequestId } from './api'
import { navigate } from './App'
import { FigureView, MathText } from './components'
import { auth } from './firebase'
import { deleteCard, saveCard, useCards, useProgression } from './store'

/** Opens the topic's tankekort if one exists, otherwise the page where it is made. */
export function openCard(cards: Card[] | undefined, level: string, topic: string) {
  const found = cards && findCard(cards, level, topic)
  if (found) navigate(`/tankekort/${found.id}`)
  else navigate(`/timen?kort&niveau=${encodeURIComponent(level)}&emne=${encodeURIComponent(topic)}`)
}

/** The card on screen: definition in the middle, boxes around it, mistakes and "prøv selv". */
export function CardView({ card, level, big = false }: { card: CardContent; level: string; big?: boolean }) {
  return (
    <article className={`tcard${big ? ' big' : ''}`}>
      <header className="tcard-head">
        <h2>{card.title}</h2>
        <span>Tankekort · {level}</span>
      </header>
      <div className="tcard-def">
        <p>
          <MathText text={card.definition} />
        </p>
        {card.keywords.length > 0 && (
          <p className="tcard-keys">
            Husk ordene:{' '}
            {card.keywords.map((k) => (
              <span key={k} className="tcard-key">
                {k}
              </span>
            ))}
          </p>
        )}
      </div>
      <div className="tcard-boxes">
        {card.boxes.map((b, i) => (
          <section key={i} className="tcard-box">
            <h3>
              <span className="tcard-n">{i + 1}</span> {b.heading}
            </h3>
            <p className="tcard-text">
              <MathText text={b.text} />
            </p>
            {b.example.trim() && (
              <p className="tcard-ex">
                <MathText text={b.example} />
              </p>
            )}
          </section>
        ))}
        {card.figure && (
          <section className="tcard-box">
            <h3>Figur</h3>
            <FigureView figure={card.figure} maxWidth={big ? 460 : 320} maxHeight={big ? 300 : 200} />
          </section>
        )}
      </div>
      <section className="tcard-pit">
        <h3>Pas på</h3>
        <ul>
          {card.pitfalls.map((p, i) => (
            <li key={i}>
              <MathText text={p} />
            </li>
          ))}
        </ul>
      </section>
      <section className="tcard-try">
        <h3>Prøv selv</h3>
        <ol>
          {card.tryIt.map((t, i) => (
            <li key={i}>
              <MathText text={t.question} />
              <details>
                <summary>Vis facit</summary>
                <MathText text={t.answer} />
              </details>
            </li>
          ))}
        </ol>
      </section>
    </article>
  )
}

async function downloadCard(card: Card) {
  const { buildCardPdf, downloadPdf } = await import('./pdf')
  downloadPdf(await buildCardPdf(card), `Tankekort - ${card.title} - ${levelLabel(card)}.pdf`)
}

/** "Til timen" → Tankekort: make a new card or find one in the bank. */
export function CardsTab({ uid, preferred }: { uid: string; preferred?: string }) {
  const params = new URLSearchParams(location.search)
  const cards = useCards()
  const { progression } = useProgression(uid)
  const [level, setLevel] = useState(params.get('niveau') ?? preferred ?? '5')
  const topics = useMemo(() => levelTopics(level), [level])
  const [topic, setTopic] = useState(params.get('emne') ?? '')
  const [own, setOwn] = useState('')
  const [draft, setDraft] = useState<{ card: CardContent; checked: number; problems: string[]; area: string; topic: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)
  const chosen = own.trim() || topic
  const area = topics.find((t) => t.topic === topic)?.area ?? topics[0]?.area ?? 'Tal og regnestrategier'
  const existing = cards && chosen ? findCard(cards, level, chosen) : undefined
  const onLevel = (cards ?? []).filter((c) => levelKey(c) === level)

  const make = async () => {
    if (!chosen || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError(null)
    setDraft(null)
    const lv = levelOf(level)
    try {
      const r = await makeCard({
        grade: lv.grade,
        niveau: lv.niveau,
        area: area as never,
        topic: chosen,
        progression: progressionContext(progression, level),
        requestId: newRequestId(),
      })
      setDraft({ ...r, area, topic: chosen })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const save = async () => {
    if (!draft) return
    const lv = levelOf(level)
    const id = await saveCard(uid, { ...draft.card, grade: lv.grade, niveau: lv.niveau, area: draft.area, topic: draft.topic, checked: draft.checked })
    navigate(`/tankekort/${id}`)
  }

  return (
    <>
      <p className="lead">
        Ét emne på én side til eleverne: en kort forklaring, regler med eksempler, typiske fejl og et par opgaver at prøve selv. Til
        print, til tavlen og som opslag, når de regner. Tallene i eksemplerne regnes efter, før du ser kortet.
      </p>
      <section className="panel sub-form" aria-label="Lav tankekort">
        <label className="field">
          <span className="field-label">Klassetrin</span>
          <select aria-label="Klassetrin" value={level} onChange={(e) => (setLevel(e.target.value), setTopic(''), setDraft(null))}>
            {LEVELS.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Emne</span>
          <select aria-label="Emne" value={topic} onChange={(e) => (setTopic(e.target.value), setOwn(''), setDraft(null))}>
            <option value="">Vælg emne …</option>
            {topics.map((t) => (
              <option key={t.topic} value={t.topic}>
                {t.topic}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Eller skriv selv</span>
          <input value={own} onChange={(e) => (setOwn(e.target.value), setDraft(null))} maxLength={60} placeholder="fx Vinkeltyper" />
        </label>
        <div className="actions wide">
          {existing && !draft && (
            <button type="button" className="btn outline" onClick={() => navigate(`/tankekort/${existing.id}`)}>
              Åbn det eksisterende tankekort om {existing.title}
            </button>
          )}
          <button type="button" className="btn primary" disabled={!chosen || busy} onClick={make}>
            {busy ? 'Laver tankekortet … (ca. 30 sek.)' : existing ? 'Lav et nyt tankekort' : 'Lav tankekort'}
          </button>
        </div>
        {error && <p className="notice attention wide">{error}</p>}
      </section>

      {draft && (
        <section className="panel" aria-label="Nyt tankekort">
          <p className={`notice ${draft.problems.length ? 'attention' : 'ok'}`}>
            {draft.problems.length
              ? `Kontrollen fandt ${draft.problems.length} ${draft.problems.length === 1 ? 'ting' : 'ting'}, der bør tjekkes: ${draft.problems.join(' ')}`
              : `${draft.checked} regneeksempler og svar er regnet efter og stemmer.`}
          </p>
          <CardView card={draft.card} level={levelOf(level).label} />
          <div className="actions">
            <button type="button" className="btn primary" onClick={save}>
              Gem tankekortet i banken
            </button>
            <button type="button" className="btn ghost" onClick={make} disabled={busy}>
              Lav et andet
            </button>
          </div>
        </section>
      )}

      <section className="panel" aria-label="Tankekort i banken">
        <h2>Tankekort på {levelOf(level).label}</h2>
        {cards === undefined ? (
          <p className="muted">Henter …</p>
        ) : onLevel.length === 0 ? (
          <p className="muted">Der er ingen tankekort på klassetrinnet endnu. Lav det første ovenfor.</p>
        ) : (
          <div className="tcard-list">
            {onLevel.map((c) => (
              <button key={c.id} type="button" className="tcard-chip" onClick={() => navigate(`/tankekort/${c.id}`)}>
                <strong>{c.title}</strong>
                <span className="muted small">{c.topic}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </>
  )
}

/** /tankekort/<id>: one card with download, board and delete. */
export function CardPage({ uid, id }: { uid: string; id: string }) {
  const cards = useCards()
  const card = cards?.find((c) => c.id === id)
  const [busy, setBusy] = useState(false)
  if (cards === undefined) return <p className="muted">Henter …</p>
  if (!card) return <p className="muted">Tankekortet findes ikke.</p>
  const mayDelete = card.ownerUid === uid || isAdminEmail(auth.currentUser?.email)
  return (
    <>
      <div className="page-head">
        <h1>Tankekort: {card.title}</h1>
        <div className="actions">
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await downloadCard(card).finally(() => setBusy(false))
            }}
          >
            {busy ? 'Henter …' : 'Download PDF'}
          </button>
          <button type="button" className="btn outline" onClick={() => navigate(`/tavle/kort/${card.id}`)}>
            ▶ Vis på tavlen
          </button>
          <button type="button" className="btn ghost" onClick={() => navigate(`/timen?kort&niveau=${levelKey(card)}`)}>
            ← Alle tankekort
          </button>
        </div>
      </div>
      <p className="muted small">
        {levelLabel(card)} · {card.area} · {card.checked} regneeksempler og svar er regnet efter.
      </p>
      <CardView card={card} level={levelLabel(card)} />
      {mayDelete && (
        <div className="actions">
          <button
            type="button"
            className="btn ghost danger"
            onClick={async () => {
              if (!confirm(`Slette tankekortet om ${card.title}?`)) return
              await deleteCard(card.id)
              navigate(`/timen?kort&niveau=${levelKey(card)}`)
            }}
          >
            Slet tankekortet
          </button>
        </div>
      )}
    </>
  )
}

/** /tavle/kort/<id>: the card on the projector. */
export function CardBoard({ id }: { id: string }) {
  const cards = useCards()
  const card = cards?.find((c) => c.id === id)
  return (
    <div className="board">
      <header className="board-bar">
        <button type="button" className="btn ghost sm" onClick={() => navigate(card ? `/tankekort/${card.id}` : '/timen?kort')}>
          ← Tilbage
        </button>
        <span className="board-title">Tankekort</span>
      </header>
      <main className="board-body">{card ? <CardView card={card} level={levelLabel(card)} big /> : <p className="board-msg">Henter …</p>}</main>
    </div>
  )
}

/** A button that opens the topic's tankekort, or makes one if none exists yet. */
export function CardButton({ level, topic, className = 'btn ghost sm' }: { level: string; topic: string; className?: string }) {
  const cards = useCards()
  const found = cards && findCard(cards, level, topic)
  return (
    <button type="button" className={className} disabled={cards === undefined} onClick={() => openCard(cards, level, topic)} title={`Tankekort om ${topic}`}>
      {found ? `🗺 Tankekort: ${found.title}` : `🗺 Lav tankekort om ${topic.toLowerCase()}`}
    </button>
  )
}
