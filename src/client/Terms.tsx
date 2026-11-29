import { useRef } from 'react'
import { copyrightLine, LICENSE_LINE, TERMS } from '../shared/license'

/** A button that opens the terms of use; used in the footer and by the downloads. */
export function TermsButton({ label = 'Vilkår for brug', className = 'linklike' }: { label?: string; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current?.showModal()}>
        {label}
      </button>
      <dialog ref={ref} className="terms" onClick={(e) => e.target === ref.current && ref.current?.close()}>
        <h2>Vilkår for brug</h2>
        {TERMS.map((t) => (
          <section key={t.heading}>
            <h3>{t.heading}</h3>
            <p>{t.text}</p>
          </section>
        ))}
        <p className="muted small">{copyrightLine()}</p>
        <div className="actions">
          <button type="button" className="btn primary" onClick={() => ref.current?.close()}>
            Luk
          </button>
        </div>
      </dialog>
    </>
  )
}

export function AppFooter() {
  return (
    <footer className="app-footer frame">
      <span>
        {copyrightLine()} {LICENSE_LINE}
      </span>
      <TermsButton />
    </footer>
  )
}
