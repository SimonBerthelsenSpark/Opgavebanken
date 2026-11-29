import { copyrightLine, LICENSE_LINE } from '../../shared/license'
import { navigate } from '../App'
import { TermsButton } from '../Terms'

const STEPS = [
  { n: '1', title: 'Find eller generér', text: 'Vælg opgaver i den fælles bank, eller lad AI lave nye til dit klassetrin og emne på et minut.' },
  { n: '2', title: 'Sammensæt', text: 'Sæt flueben ved opgaverne, eller få et sæt, en prøve eller en hel årsplan foreslået.' },
  { n: '3', title: 'Brug det', text: 'Print opgavesæt, rettevejledning og pointtabel, del med eleverne via QR-kode, eller vis det på tavlen.' },
]

const FEATURES: { icon: string; title: string; text: string }[] = [
  { icon: '📚', title: 'Fælles opgavebank', text: 'Alle opgaver samlet ét sted. Filtrér på klassetrin, område, emne og sværhedsgrad.' },
  { icon: '✨', title: 'AI-opgaver med kontrol', text: 'Nye opgaver efter din progression. Facit regnes efter, og figurernes mål tjekkes, før du ser dem.' },
  { icon: '📄', title: 'Tre dokumenter pr. sæt', text: 'Opgavesæt, rettevejledning med delpoint og pointtabel. Som PDF eller Word, klar til print.' },
  { icon: '📝', title: 'Prøver i rigtigt format', text: 'Terminsprøver som FP9 og FP10 og årsprøver til 7. og 8. klasse, med forside og dele.' },
  { icon: '🖥️', title: 'Tavletilstand', text: 'Én opgave ad gangen på projektoren, løsningen trin for trin og en timer. Også “dagens opgave”.' },
  { icon: '🗓️', title: 'Forløb og årsplan', text: 'Året uge for uge efter emnerne for klassetrinnet, med et opgavesæt til hvert forløb.' },
  { icon: '📱', title: 'Digitalt til eleverne', text: 'Del sættet med et link eller en QR-kode. Eleverne ser opgaverne, men ikke facit.' },
  { icon: '🎯', title: 'Differentiering og point', text: 'Lav lettere eller sværere udgaver, tast klassens point ind, og se, hvad klassen havde svært ved.' },
]

const PROMISES = [
  'Facit og løsningsforslag til alle opgaver',
  'Pointkriterier til hver delopgave',
  'Figurer med korrekte mål',
  'Opgaver efter Fælles Mål og gymnasiets læreplaner',
]

/** The front page for visitors who are not logged in. */
export function Landing({ loggedIn = false }: { loggedIn?: boolean }) {
  // logged-in teachers see the same page, with the buttons leading into the app
  const login = (mode: 'login' | 'create') => navigate(loggedIn ? '/' : mode === 'create' ? '/opret' : '/login')
  return (
    <div className="landing">
      <header className="landing-top frame">
        <span className="wordmark">
          <span className="marking">Opgave</span>banken <small>fra AImforA</small>
        </span>
        <div className="landing-top-actions">
          {loggedIn ? (
            <button type="button" className="btn primary" onClick={() => navigate('/')}>
              Gå til opgavebanken →
            </button>
          ) : (
            <>
              <button type="button" className="btn ghost" onClick={() => login('login')}>
                Log ind
              </button>
              <button type="button" className="btn primary" onClick={() => login('create')}>
                Opret bruger
              </button>
            </>
          )}
        </div>
      </header>

      <section className="hero frame">
        <div className="hero-text">
          <p className="eyebrow">Matematik · 1.–10. klasse og gymnasiet</p>
          <h1>
            Færdige matematiksæt med <span className="marking">facit, rettevejledning og pointtabel</span> på få minutter.
          </h1>
          <p className="hero-lead">
            Opgavebanken samler opgaver, AI-generering, prøver og årsplan ét sted, så du bruger tiden på eleverne i stedet for på at
            lave opgaver.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn primary lg" onClick={() => login('create')}>
              {loggedIn ? 'Gå til opgavebanken' : 'Kom i gang'}
            </button>
            {!loggedIn && (
              <button type="button" className="btn ghost lg" onClick={() => login('login')}>
                Jeg har allerede en bruger
              </button>
            )}
          </div>
          <ul className="hero-checks">
            {PROMISES.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
        <div className="hero-art" aria-hidden="true">
          <Sheet className="s3" title="Pointtabel" kind="table" />
          <Sheet className="s2" title="Rettevejledning" kind="guide" />
          <Sheet className="s1" title="Opgavesæt" kind="tasks" />
        </div>
      </section>

      <section className="frame landing-section">
        <h2 className="section-title">Sådan virker det</h2>
        <ol className="steps">
          {STEPS.map((s) => (
            <li key={s.n} className="step">
              <span className="step-n">{s.n}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="frame landing-section">
        <h2 className="section-title">Det kan du</h2>
        <div className="features">
          {FEATURES.map((f) => (
            <article key={f.title} className="feature">
              <span className="feature-icon" aria-hidden="true">
                {f.icon}
              </span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="frame landing-section">
        <div className="levels">
          <div>
            <h2 className="section-title">Til hele vejen</h2>
            <p className="muted">Opgaver og progression til alle klassetrin og gymnasiets niveauer.</p>
          </div>
          <div className="level-chips">
            {['1.–3. klasse', '4.–6. klasse', '7.–9. klasse', '10. klasse', 'Matematik C', 'Matematik B', 'Matematik A'].map((l) => (
              <span key={l} className="level-chip">
                {l}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="frame landing-cta">
        <h2>Klar til at lave dit {loggedIn ? 'næste' : 'første'} opgavesæt?</h2>
        <p>
          {loggedIn
            ? 'Find opgaver i banken, generér nye, eller sammensæt en prøve.'
            : 'Opret en bruger med din e-mail, vælg dit klassetrin, og find de første opgaver med det samme.'}
        </p>
        <button type="button" className="btn primary lg" onClick={() => login('create')}>
          {loggedIn ? 'Gå til opgavebanken' : 'Opret bruger'}
        </button>
      </section>

      <footer className="app-footer frame">
        <span>
          {copyrightLine()} {LICENSE_LINE}
        </span>
        <TermsButton />
      </footer>
    </div>
  )
}

/** A stylised A4 sheet for the hero illustration. */
function Sheet({ className, title, kind }: { className: string; title: string; kind: 'tasks' | 'guide' | 'table' }) {
  return (
    <div className={`sheet ${className}`}>
      <div className="sheet-title">{title}</div>
      {kind === 'tasks' && (
        <>
          <div className="sheet-band">Opgave 1 · Skyggens længde</div>
          <div className="sheet-row">
            <span className="sheet-fig" />
            <span className="sheet-lines">
              <i />
              <i />
              <i className="short" />
            </span>
          </div>
          <div className="sheet-q">
            <b>1a</b> <i />
          </div>
          <div className="sheet-write" />
          <div className="sheet-q">
            <b>1b</b> <i />
          </div>
          <div className="sheet-write" />
        </>
      )}
      {kind === 'guide' && (
        <>
          <div className="sheet-band">Facit og delpoint</div>
          <div className="sheet-answer">h = 6,9 m</div>
          <div className="sheet-lines">
            <i />
            <i className="short" />
          </div>
        </>
      )}
      {kind === 'table' && (
        <div className="sheet-table">
          {[1, 2, 3, 4].map((r) => (
            <span key={r} />
          ))}
        </div>
      )}
    </div>
  )
}
