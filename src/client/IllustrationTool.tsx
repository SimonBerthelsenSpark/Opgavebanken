import type { Task } from '../shared/domain'
import { enqueueIllustrations, resetIllustrationProgress, useIllustrationProgress } from './illustrations'
import { setIllustration } from './store'

const job = (t: Task) => ({ id: t.id, title: t.title, intro: t.intro, topic: t.topic, area: t.area, grade: t.grade })

/** Admin: give every task in the bank an illustration in the house style. */
export function IllustrationTool({ tasks }: { tasks: Task[] }) {
  const p = useIllustrationProgress()
  const missing = tasks.filter((t) => !t.illustration)
  const busy = p.running > 0 || p.done + p.failed < p.queued
  return (
    <>
      <p className="lead">
        Alle nye opgaver får automatisk en illustration i Opgavebankens egen stil, når de gemmes. Her kan du give opgaverne, der
        allerede ligger i banken, et billede.
      </p>
      <section className="stats">
        <div className="panel stat">
          <span className="field-label">Med billede</span>
          <strong className="num">{tasks.length - missing.length}</strong>
        </div>
        <div className="panel stat">
          <span className="field-label">Uden billede</span>
          <strong className="num">{missing.length}</strong>
        </div>
        {p.queued > 0 && (
          <div className="panel stat">
            <span className="field-label">Denne kørsel</span>
            <strong className="num">
              {p.done}/{p.queued}
            </strong>
            {p.failed > 0 && <span className="hint">{p.failed} fejlede: {p.lastError}</span>}
          </div>
        )}
      </section>
      <div className="actions">
        <button
          type="button"
          className="btn primary"
          disabled={busy || !missing.length}
          onClick={() => {
            resetIllustrationProgress()
            enqueueIllustrations(missing.map(job), setIllustration, true)
          }}
        >
          {busy ? `Laver billeder (${p.done}/${p.queued}) …` : `Lav billeder til alle ${missing.length} opgaver uden billede`}
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy || !tasks.length}
          onClick={() => {
            if (!window.confirm(`Lav nye billeder til alle ${tasks.length} opgaver? De gamle billeder erstattes, når de nye er klar.`)) return
            resetIllustrationProgress()
            enqueueIllustrations(tasks.map(job), setIllustration, true)
          }}
        >
          Lav alle {tasks.length} billeder om
        </button>
      </div>
      <p className="muted small">
        Billederne er sort-hvide stregtegninger, så de printer pænt på skolens printer. "Lav alle billeder om" giver også de
        opgaver, der allerede har et billede, en ny tegning i den stil. Ét billede tager 10–30 sekunder og koster typisk få øre. Der laves to ad gangen; du kan arbejde videre imens, men lad fanen
        være åben.
      </p>
    </>
  )
}

export function RegenerateButton({ task }: { task: Task }) {
  const p = useIllustrationProgress()
  return (
    <button
      type="button"
      className="btn ghost sm"
      disabled={p.running > 0}
      onClick={() => enqueueIllustrations([job(task)], setIllustration, true)}
      title="Lav en ny illustration til opgaven"
    >
      {task.illustration ? 'Nyt billede' : 'Lav billede'}
    </button>
  )
}
