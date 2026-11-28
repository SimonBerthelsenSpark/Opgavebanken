import { createContext, useContext, useSyncExternalStore } from 'react'
import { auth } from './firebase'

/**
 * AI illustrations for tasks: a small queue that runs in the background (two at a time), so
 * new tasks get their picture shortly after they are saved, and the admin can illustrate the whole
 * bank. The on/off switch is the teacher's own setting.
 */

export interface IllustrationJob {
  id: string
  title: string
  intro: string
  topic: string
  area: string
  grade: number
}

let enabled = true
export const setIllustrationsEnabled = (v: boolean) => {
  enabled = v
}
export const illustrationsEnabled = () => enabled

/** React side: whether pictures are shown, and a toggle. */
export const IllustrationsContext = createContext<{ on: boolean; toggle: () => void }>({ on: true, toggle: () => {} })
export const useIllustrations = () => useContext(IllustrationsContext)

type Save = (id: string, url: string) => Promise<void>
const queue: { job: IllustrationJob; save: Save }[] = []
const state = { queued: 0, done: 0, failed: 0, running: 0, lastError: '' }
let snapshot = { ...state }
const listeners = new Set<() => void>()
const emit = () => {
  snapshot = { ...state }
  for (const l of listeners) l()
}

export function useIllustrationProgress() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => snapshot,
  )
}

async function illustrate(job: IllustrationJob): Promise<string> {
  const user = auth.currentUser
  if (!user) throw new Error('Ikke logget ind')
  const call = async (token: string) =>
    fetch('/api/illustrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ taskId: job.id, title: job.title, intro: job.intro, topic: job.topic, area: job.area, grade: job.grade }),
    })
  let res = await call(await user.getIdToken())
  if (res.status === 403) res = await call(await user.getIdToken(true))
  const data = JSON.parse((await res.text()) || '{}') as { url?: string; error?: string }
  if (!res.ok || !data.url) throw new Error(data.error ?? `Serverfejl (${res.status})`)
  return data.url
}

function pump() {
  while (state.running < 2 && queue.length) {
    const next = queue.shift() as { job: IllustrationJob; save: Save }
    state.running++
    emit()
    illustrate(next.job)
      .then((url) => next.save(next.job.id, url))
      .then(() => {
        state.done++
      })
      .catch((e: Error) => {
        state.failed++
        state.lastError = e.message
      })
      .finally(() => {
        state.running--
        if (!queue.length && !state.running) state.queued = state.done + state.failed
        emit()
        pump()
      })
  }
}

export function enqueueIllustrations(jobs: IllustrationJob[], save: Save, force = false) {
  if (!force && !enabled) return
  for (const job of jobs) queue.push({ job, save })
  state.queued += jobs.length
  emit()
  pump()
}

export function resetIllustrationProgress() {
  if (state.running || queue.length) return
  Object.assign(state, { queued: 0, done: 0, failed: 0, lastError: '' })
  emit()
}
