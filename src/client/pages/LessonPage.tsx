import { useState } from 'react'
import { CardsTab } from '../Cards'
import { ExitSetup } from './ExitPages'
import { SubstitutePage } from './SubstitutePage'

/** "Til timen": tools for the lesson itself. */
export function LessonPage({ uid, preferred }: { uid: string; preferred?: string }) {
  const q = location.search
  const [tab, setTab] = useState<'kort' | 'exit' | 'vikar'>(q.includes('vikar') ? 'vikar' : q.includes('exit') ? 'exit' : 'kort')
  return (
    <>
      <div className="page-head">
        <h1>Til timen</h1>
      </div>
      <div className="tabs-inline" role="tablist">
        {(
          [
            ['kort', 'Tankekort'],
            ['exit', 'Exit ticket'],
            ['vikar', 'Vikarpakke'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'kort' ? (
        <CardsTab uid={uid} preferred={preferred} />
      ) : tab === 'exit' ? (
        <ExitSetup uid={uid} preferred={preferred} />
      ) : (
        <SubstitutePage uid={uid} preferred={preferred} />
      )}
    </>
  )
}
