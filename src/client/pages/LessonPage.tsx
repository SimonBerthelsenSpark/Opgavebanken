import { useState } from 'react'
import { ExitSetup } from './ExitPages'
import { SubstitutePage } from './SubstitutePage'

/** "Til timen": tools for the lesson itself. */
export function LessonPage({ uid, preferred }: { uid: string; preferred?: string }) {
  const [tab, setTab] = useState<'exit' | 'vikar'>(location.search.includes('vikar') ? 'vikar' : 'exit')
  return (
    <>
      <div className="page-head">
        <h1>Til timen</h1>
      </div>
      <div className="tabs-inline" role="tablist">
        {(
          [
            ['exit', 'Exit ticket'],
            ['vikar', 'Vikarpakke'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'exit' ? <ExitSetup uid={uid} preferred={preferred} /> : <SubstitutePage uid={uid} preferred={preferred} />}
    </>
  )
}
