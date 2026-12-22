import { api } from './api'
import type { VisitStep } from './api/types'
import type { BranchId } from './catalog'
import { cairoDate } from './format'

const KEY = 'km.visit.v1'
/** Sends one step at most this many times a day, so a broken connection cannot loop. */
const MAX_TRIES = 4
/** Waits before the automatic retries. */
const RETRY_MS = [3_000, 20_000]

interface Visit {
  id: string
  date: string
  /** Steps the server has confirmed. */
  done: string[]
  /** Steps still to be confirmed, with how often they were tried. */
  waiting?: Record<string, number>
}

const sending = new Set<string>()

function read(today: string): Visit {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Visit | null
  return saved && saved.date === today ? saved : { id: crypto.randomUUID(), date: today, done: [] }
}
const save = (visit: Visit) => localStorage.setItem(KEY, JSON.stringify(visit))

/**
 * Sends a waiting step and marks it done only once the server has it. Sending one twice is safe:
 * the database keeps one row per visit, day, step and branch.
 */
function send(key: string, today: string, retry = 0): void {
  if (sending.has(key)) return
  const visit = read(today)
  const tries = visit.waiting?.[key]
  if (tries === undefined || tries >= MAX_TRIES) return
  save({ ...visit, waiting: { ...visit.waiting, [key]: tries + 1 } })
  sending.add(key)
  const [step, branchId] = key.split('|') as [VisitStep, BranchId | '']
  api
    .logVisit(visit.id, step, branchId || undefined)
    .then(() => {
      sending.delete(key)
      const now = read(today)
      if (now.id !== visit.id) return
      const waiting = { ...now.waiting }
      delete waiting[key]
      save({ ...now, done: [...new Set([...now.done, key])], waiting })
    })
    .catch(() => {
      sending.delete(key)
      if (retry < RETRY_MS.length) setTimeout(() => flush(retry + 1), RETRY_MS[retry])
    })
}

/** Tries again whatever today's visit has not managed to send. */
function flush(retry = 0): void {
  try {
    const today = cairoDate(new Date())
    for (const key of Object.keys(read(today).waiting ?? {})) send(key, today, retry)
  } catch {
    /* storage blocked */
  }
}
if (typeof window !== 'undefined') window.addEventListener('online', () => flush())

/**
 * Records how far this visit got (see visit_funnel in the database), once per step and branch a
 * day. The visit id is random and changes every day; nothing about the person is sent. So the
 * numbers count browsers per day, not people. Automated browsers (tests, speed checks) are not
 * counted.
 */
export function recordStep(step: VisitStep, branchId?: BranchId): void {
  try {
    if (typeof navigator !== 'undefined' && navigator.webdriver) return
    const today = cairoDate(new Date())
    const visit = read(today)
    const key = `${step}|${branchId ?? ''}`
    if (!visit.done.includes(key) && visit.waiting?.[key] === undefined) save({ ...visit, waiting: { ...visit.waiting, [key]: 0 } })
    flush()
  } catch {
    /* storage blocked: the visit is simply not counted */
  }
}
