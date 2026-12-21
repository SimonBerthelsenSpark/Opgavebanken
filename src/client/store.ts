import type { CoursePlan } from '../shared/course'
import type { ExamInfo } from '../shared/exam'
import type { ExitAnswer, ExitKey, ExitTicket } from '../shared/exit'
import type { Card } from '../shared/cards'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  deleteField,
  arrayRemove,
  arrayUnion,
  writeBatch,
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { type SavedSet, type StudentSet, type Task, type TaskContent, taskPoints, toStudentSet } from '../shared/domain'
import { DEFAULT_PROGRESSION, type Progression } from '../shared/progression'
import { checkTask } from '../shared/validate'
import { decodeTask, encodeTask } from '../shared/codec'
import { db } from './firebase'
import { enqueueIllustrations } from './illustrations'

/** Firestore rejects `undefined`; a JSON round trip removes it. */
const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v))

/** The shared bank: every logged-in teacher sees every task. */
const tasksCol = () => collection(db, 'tasks')
/** Where version 1 kept each teacher's private bank (moved to the shared bank on login). */
const oldTasksCol = (uid: string) => collection(db, 'users', uid, 'tasks')
const setsCol = (uid: string) => collection(db, 'users', uid, 'sets')

export function useTasks(_uid: string) {
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(
    () =>
      onSnapshot(
        query(tasksCol(), orderBy('createdAt', 'desc')),
        (snap) => setTasks(snap.docs.map((d) => decodeTask({ ...(d.data() as Task), id: d.id }))),
        (e) => setError(e.message),
      ),
    [],
  )
  return { tasks, error }
}

export async function saveNewTasks(
  uid: string,
  items: (TaskContent & { editedByTeacher?: boolean; source?: Task['source']; variantOf?: string })[],
): Promise<string[]> {
  const batch = writeBatch(db)
  const ids: string[] = []
  const now = Date.now()
  items.forEach((t, i) => {
    const { issues, verified } = checkTask(t)
    const ref = doc(tasksCol())
    ids.push(ref.id)
    const { editedByTeacher, source, ...content } = t as TaskContent & { editedByTeacher?: boolean; id?: string; source?: Task['source'] }
    delete (content as { id?: string }).id
    batch.set(
      ref,
      clean({
        ...encodeTask(content),
        ownerUid: uid,
        issues,
        verified,
        source: source ?? 'ai',
        editedByTeacher: Boolean(editedByTeacher),
        createdAt: now + (items.length - i), // keep generation order in the newest-first list
        updatedAt: now,
      }),
    )
  })
  await batch.commit()
  // pictures follow shortly, in the background (if the teacher has illustrations switched on)
  enqueueIllustrations(
    items.map((t, i) => ({ id: ids[i], title: t.title, intro: t.intro, topic: t.topic, area: t.area, grade: t.grade })),
    setIllustration,
  )
  return ids
}

export const setIllustration = (id: string, url: string) => updateDoc(doc(tasksCol(), id), { illustration: url })

export async function updateTask(uid: string, task: Task): Promise<void> {
  const { id, ...rest } = task
  const { issues, verified } = checkTask(rest)
  await updateDoc(doc(tasksCol(), id), clean({ ...encodeTask(rest), issues, verified, editedByTeacher: true, updatedAt: Date.now() }))
}

export const deleteTask = (_uid: string, id: string) => deleteDoc(doc(tasksCol(), id))

/** Saves a frozen copy of the tasks; later edits in the bank do not change it. */
export async function saveSet(uid: string, title: string, tasks: Task[], extra: { exam?: ExamInfo; substitute?: import('../shared/substitute').SubstituteInfo } = {}): Promise<string> {
  const ref = await addDoc(
    setsCol(uid),
    clean({ title, createdAt: Date.now(), tasks: tasks.map(encodeTask), totalPoints: tasks.reduce((s, t) => s + taskPoints(t), 0), ...extra }),
  )
  // the admin overview shows how many sets a teacher has, without reading the private sets
  await setDoc(profileDoc(uid), { setCount: increment(1) }, { merge: true }).catch(() => undefined)
  // "brugt i N sæt" on each task in the shared bank (anyone may add exactly one)
  await Promise.all(
    [...new Set(tasks.map((t) => t.id))].map((id) => updateDoc(doc(tasksCol(), id), { usedCount: increment(1) }).catch(() => undefined)),
  )
  return ref.id
}

export function useSets(uid: string) {
  const [sets, setSets] = useState<SavedSet[] | null>(null)
  useEffect(
    () =>
      onSnapshot(query(setsCol(uid), orderBy('createdAt', 'desc')), (snap) =>
        setSets(snap.docs.map((d) => { const v = d.data() as SavedSet; return { ...v, id: d.id, tasks: v.tasks.map(decodeTask) } })),
      ),
    [uid],
  )
  return sets
}

export async function loadSet(uid: string, id: string): Promise<SavedSet | null> {
  const snap = await getDoc(doc(setsCol(uid), id))
  if (!snap.exists()) return null
  const v = snap.data() as SavedSet
  return { ...v, id: snap.id, tasks: v.tasks.map(decodeTask) }
}

export const renameSet = (uid: string, id: string, title: string) => updateDoc(doc(setsCol(uid), id), { title })
export async function deleteSet(uid: string, id: string) {
  await deleteDoc(doc(setsCol(uid), id))
  await setDoc(profileDoc(uid), { setCount: increment(-1) }, { merge: true }).catch(() => undefined)
}

const progressionDoc = (uid: string) => doc(db, 'users', uid, 'meta', 'progression')

export function useProgression(uid: string) {
  const [progression, setProgression] = useState<Progression>(DEFAULT_PROGRESSION)
  const [custom, setCustom] = useState(false)
  useEffect(
    () =>
      onSnapshot(progressionDoc(uid), (snap) => {
        const data = snap.data() as { grades?: Progression } | undefined
        if (data?.grades) {
          setProgression({ ...DEFAULT_PROGRESSION, ...data.grades })
          setCustom(true)
        } else {
          setProgression(DEFAULT_PROGRESSION)
          setCustom(false)
        }
      }),
    [uid],
  )
  return { progression, custom }
}

/** The teacher's course plans, one per level (users/{uid}/plans/{level}). */
export function useCoursePlan(uid: string, level: string) {
  const [plan, setPlan] = useState<CoursePlan | null | undefined>(undefined)
  useEffect(() => {
    setPlan(undefined)
    return onSnapshot(doc(db, 'users', uid, 'plans', level), (snap) => setPlan(snap.exists() ? (snap.data() as CoursePlan) : null))
  }, [uid, level])
  return plan
}
export const saveCoursePlan = (uid: string, plan: CoursePlan) => setDoc(doc(db, 'users', uid, 'plans', plan.level), clean({ ...plan, updatedAt: Date.now() }))
export const deleteCoursePlan = (uid: string, level: string) => deleteDoc(doc(db, 'users', uid, 'plans', level))

export const saveProgression = (uid: string, grades: Progression) =>
  setDoc(progressionDoc(uid), { grades, updatedAt: Date.now() })
export const resetProgression = (uid: string) => deleteDoc(progressionDoc(uid))

/** Moves tasks from the old private bank (users/{uid}/tasks) into the shared bank, once. */
export async function migratePrivateTasks(uid: string): Promise<number> {
  const old = await getDocs(oldTasksCol(uid))
  if (old.empty) return 0
  const batch = writeBatch(db)
  for (const d of old.docs) {
    batch.set(doc(tasksCol(), d.id), { ...d.data(), ownerUid: uid })
    batch.delete(d.ref)
  }
  await batch.commit()
  return old.size
}

// ---- profiles and logins (for the admin overview)

export interface Profile {
  uid: string
  email: string | null
  name: string | null
  provider: string
  emailVerified: boolean
  createdAt: number
  lastLoginAt: number
  loginCount: number
  setCount?: number
  preferredLevel?: string
  onboarded?: boolean
  /** Show AI illustrations (default on). */
  illustrations?: boolean
}

export interface LoginEntry {
  id: string
  uid: string
  email: string | null
  at: number
  device: string
}

const profileDoc = (uid: string) => doc(db, 'profiles', uid)

function device(): string {
  const ua = navigator.userAgent
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? `${browser} på ${os}` : browser
}

/** Records a login once per browser session: updates the profile and adds a login entry. */
export async function recordLogin(user: {
  uid: string
  email: string | null
  displayName: string | null
  emailVerified: boolean
  providerData: { providerId: string }[]
  metadata: { creationTime?: string }
}): Promise<void> {
  const flag = `ob.login.${user.uid}`
  if (sessionStorage.getItem(flag)) return
  const now = Date.now()
  await setDoc(
    profileDoc(user.uid),
    {
      uid: user.uid,
      email: user.email,
      name: user.displayName,
      provider: user.providerData[0]?.providerId ?? 'password',
      emailVerified: user.emailVerified,
      createdAt: user.metadata.creationTime ? Date.parse(user.metadata.creationTime) : now,
      lastLoginAt: now,
      loginCount: increment(1),
    },
    { merge: true },
  )
  await addDoc(collection(db, 'logins'), { uid: user.uid, email: user.email, at: now, device: device() })
  // only after both writes succeeded, so a refused write is retried on the next page load
  sessionStorage.setItem(flag, '1')
}

export function useProfiles() {
  const [profiles, setProfiles] = useState<Profile[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(
    () =>
      onSnapshot(
        collection(db, 'profiles'),
        (snap) => setProfiles(snap.docs.map((d) => d.data() as Profile)),
        (e) => setError(e.message),
      ),
    [],
  )
  return { profiles, error }
}

export function useLogins(max = 100) {
  const [logins, setLogins] = useState<LoginEntry[] | null>(null)
  useEffect(
    () =>
      onSnapshot(query(collection(db, 'logins'), orderBy('at', 'desc'), limit(max)), (snap) =>
        setLogins(snap.docs.map((d) => ({ ...(d.data() as Omit<LoginEntry, 'id'>), id: d.id }))),
      ),
    [max],
  )
  return logins
}

// ---- error reports on tasks

export interface Report {
  id: string
  taskId: string
  taskTitle: string
  ownerUid: string
  reporterUid: string
  reporterEmail: string | null
  message: string
  createdAt: number
  status: 'open' | 'resolved'
  resolvedAt?: number
  resolvedBy?: string
}

/** A teacher reports something wrong in a task; the owner and admins see it and can mark it resolved. */
export async function reportTask(
  user: { uid: string; email: string | null },
  task: { id: string; title: string; ownerUid: string },
  message: string,
): Promise<void> {
  await addDoc(collection(db, 'reports'), {
    taskId: task.id,
    taskTitle: task.title,
    ownerUid: task.ownerUid,
    reporterUid: user.uid,
    reporterEmail: user.email,
    message: message.trim().slice(0, 1000),
    createdAt: Date.now(),
    status: 'open',
  })
}

export function useReports() {
  const [reports, setReports] = useState<Report[] | null>(null)
  useEffect(
    () =>
      onSnapshot(query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(300)), (snap) =>
        setReports(snap.docs.map((d) => ({ ...(d.data() as Omit<Report, 'id'>), id: d.id }))),
      ),
    [],
  )
  return reports
}

export async function resolveReport(uid: string, id: string): Promise<void> {
  await updateDoc(doc(db, 'reports', id), { status: 'resolved', resolvedAt: Date.now(), resolvedBy: uid })
}

/** The signed-in teacher's own profile (preferred level etc.). */
export function useMyProfile(uid: string) {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  useEffect(() => onSnapshot(profileDoc(uid), (snap) => setProfile(snap.exists() ? (snap.data() as Profile) : null), () => setProfile(null)), [uid])
  return profile
}

export const setPreferredLevel = (uid: string, level: string) =>
  setDoc(profileDoc(uid), { uid, preferredLevel: level, onboarded: true }, { merge: true })

// ---- digital student sets (public link without login, no answers)

const sharedDoc = (token: string) => doc(db, 'shared', token)

function newToken(): string {
  const a = new Uint8Array(15)
  crypto.getRandomValues(a)
  return [...a].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('')
}

/** Publishes the student view of a saved set and returns its token (reused if already shared). */
export async function shareSet(uid: string, set: SavedSet): Promise<string> {
  const token = set.shareToken ?? newToken()
  const student = toStudentSet(set, uid)
  await setDoc(sharedDoc(token), clean({ ...student, tasks: student.tasks.map(encodeTask) }))
  if (!set.shareToken) await updateDoc(doc(setsCol(uid), set.id), { shareToken: token })
  return token
}

export async function unshareSet(uid: string, set: SavedSet): Promise<void> {
  if (!set.shareToken) return
  await deleteDoc(sharedDoc(set.shareToken))
  await updateDoc(doc(setsCol(uid), set.id), { shareToken: deleteField() })
}

/** Reads a shared student set; works without login. */
export async function loadShared(token: string): Promise<StudentSet | null> {
  const snap = await getDoc(sharedDoc(token))
  if (!snap.exists()) return null
  const v = snap.data() as StudentSet
  return { ...v, tasks: v.tasks.map(decodeTask) }
}

// ---- the class's points for a saved set (private to the teacher)

export interface ResultRow {
  alias: string
  scores: (number | null)[]
}

const resultsDoc = (uid: string, setId: string) => doc(db, 'users', uid, 'results', setId)

export function useResults(uid: string, setId: string) {
  const [rows, setRows] = useState<ResultRow[] | null>(null)
  useEffect(
    () =>
      onSnapshot(
        resultsDoc(uid, setId),
        (snap) => setRows(snap.exists() ? ((snap.data() as { rows: ResultRow[] }).rows ?? []) : []),
        () => setRows([]),
      ),
    [uid, setId],
  )
  return rows
}

export const saveResults = (uid: string, setId: string, rows: ResultRow[]) =>
  setDoc(resultsDoc(uid, setId), { rows: clean(rows), updatedAt: Date.now() })

// ---- favourites and the teacher's own collections (private)

export interface Collection {
  id: string
  name: string
  taskIds: string[]
}
export const FAVOURITES = 'favoritter'

const collectionsCol = (uid: string) => collection(db, 'users', uid, 'collections')

export function useCollections(uid: string) {
  const [cols, setCols] = useState<Collection[]>([])
  useEffect(
    () =>
      onSnapshot(
        collectionsCol(uid),
        (snap) => setCols(snap.docs.map((d) => ({ ...(d.data() as Omit<Collection, 'id'>), id: d.id }))),
        () => setCols([]),
      ),
    [uid],
  )
  return cols
}

export async function setInCollection(uid: string, col: { id: string; name: string }, taskId: string, on: boolean) {
  await setDoc(
    doc(collectionsCol(uid), col.id),
    { name: col.name, taskIds: on ? arrayUnion(taskId) : arrayRemove(taskId) },
    { merge: true },
  )
}

export async function createCollection(uid: string, name: string, taskId?: string): Promise<string> {
  const ref = await addDoc(collectionsCol(uid), { name: name.trim().slice(0, 60), taskIds: taskId ? [taskId] : [] })
  return ref.id
}

export const deleteCollection = (uid: string, id: string) => deleteDoc(doc(collectionsCol(uid), id))

/** An editable copy of a colleague's task in your own name. */
export async function copyTask(uid: string, t: Task): Promise<string> {
  const { id: _id, ownerUid: _o, usedCount: _u, createdAt: _c, updatedAt: _up, issues: _i, verified: _v, editedByTeacher: _e, ...content } = t
  const [newId] = await saveNewTasks(uid, [{ ...content, title: `${t.title} (min kopi)`.slice(0, 120), source: t.source === 'starter' ? 'ai' : t.source }])
  return newId
}

export const setIllustrationsPref = (uid: string, on: boolean) => setDoc(profileDoc(uid), { uid, illustrations: on }, { merge: true })

// ---- exit tickets: public questions, answers from students without login, key kept by the teacher

const exitDoc = (token: string) => doc(db, 'exits', token)

export async function createExit(uid: string, ticket: Omit<ExitTicket, 'ownerUid' | 'createdAt' | 'open'>, key: Pick<ExitKey, 'values' | 'answers' | 'taskIds'>): Promise<string> {
  const token = newToken()
  const createdAt = Date.now()
  await setDoc(exitDoc(token), clean({ ...ticket, questions: ticket.questions.map(encodeTask), ownerUid: uid, createdAt, open: true }))
  await setDoc(doc(db, 'users', uid, 'exits', token), clean({ ...key, token, title: ticket.title, createdAt }))
  return token
}

export async function loadExit(token: string): Promise<ExitTicket | null> {
  const snap = await getDoc(exitDoc(token))
  if (!snap.exists()) return null
  const v = snap.data() as ExitTicket
  return { ...v, questions: v.questions.map(decodeTask) }
}

export function useExit(token: string) {
  const [t, setT] = useState<ExitTicket | null | undefined>(undefined)
  useEffect(
    () =>
      onSnapshot(
        exitDoc(token),
        (snap) => {
          if (!snap.exists()) return setT(null)
          const v = snap.data() as ExitTicket
          setT({ ...v, questions: v.questions.map(decodeTask) })
        },
        () => setT(null),
      ),
    [token],
  )
  return t
}

export const setExitOpen = (token: string, open: boolean) => updateDoc(exitDoc(token), { open })

export const submitExitAnswer = (token: string, a: Omit<ExitAnswer, 'at'>) =>
  addDoc(collection(db, 'exits', token, 'answers'), { alias: a.alias, values: a.values, at: Date.now() })

export function useExitAnswers(token: string) {
  const [rows, setRows] = useState<ExitAnswer[]>([])
  useEffect(
    () =>
      onSnapshot(query(collection(db, 'exits', token, 'answers'), orderBy('at')), (snap) => setRows(snap.docs.map((d) => d.data() as ExitAnswer)), () =>
        setRows([]),
      ),
    [token],
  )
  return rows
}

export function useExitKey(uid: string, token: string) {
  const [k, setK] = useState<ExitKey | null | undefined>(undefined)
  useEffect(() => onSnapshot(doc(db, 'users', uid, 'exits', token), (snap) => setK(snap.exists() ? (snap.data() as ExitKey) : null)), [uid, token])
  return k
}

export function useMyExits(uid: string) {
  const [rows, setRows] = useState<ExitKey[] | undefined>(undefined)
  useEffect(
    () =>
      onSnapshot(query(collection(db, 'users', uid, 'exits'), orderBy('createdAt', 'desc'), limit(10)), (snap) =>
        setRows(snap.docs.map((d) => d.data() as ExitKey)),
      ),
    [uid],
  )
  return rows
}

// ---- tankekort: shared by all teachers, like the tasks

export function useCards() {
  const [cards, setCards] = useState<Card[] | undefined>(undefined)
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'cards'), orderBy('createdAt', 'desc')),
        (snap) => setCards(snap.docs.map((d) => decodeTask({ ...(d.data() as Card), id: d.id }))),
        () => setCards([]),
      ),
    [],
  )
  return cards
}

export async function saveCard(uid: string, card: Omit<Card, 'id' | 'ownerUid' | 'createdAt'>): Promise<string> {
  const ref = await addDoc(collection(db, 'cards'), clean(encodeTask({ ...card, ownerUid: uid, createdAt: Date.now() })))
  return ref.id
}

export const deleteCard = (id: string) => deleteDoc(doc(db, 'cards', id))
