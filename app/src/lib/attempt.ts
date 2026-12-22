// The checkout sends a random reference with each order, and the server returns the same order when
// it sees a reference twice. The reference is kept here until the answer is known, so reloading the
// page after a lost connection and confirming again cannot place a second order.
const key = (branchId: string) => `km.attempt.v1.${branchId}`
/** After this long an unanswered attempt is forgotten and the next confirm is a new order. */
export const ATTEMPT_MS = 30 * 60_000

export interface Attempt {
  ref: string
  /** What was being ordered; a different order gets a different reference. */
  print: string
  at: number
}

const memory = new Map<string, Attempt>() // when the browser blocks storage

const newRef = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))

/** The attempt still waiting for an answer at this branch, if any. */
export function pendingAttempt(branchId: string, now = Date.now()): Attempt | null {
  let saved = memory.get(branchId) ?? null
  try {
    saved = (JSON.parse(localStorage.getItem(key(branchId)) ?? 'null') as Attempt | null) ?? saved
  } catch {
    /* storage blocked or damaged */
  }
  return saved && typeof saved.ref === 'string' && now - saved.at < ATTEMPT_MS ? saved : null
}

/** The reference to send: the pending one when the order is unchanged, otherwise a new one. */
export function startAttempt(branchId: string, print: string, now = Date.now()): string {
  const pending = pendingAttempt(branchId, now)
  if (pending && pending.print === print) return pending.ref
  const attempt = { ref: newRef(), print, at: now }
  memory.set(branchId, attempt)
  try {
    localStorage.setItem(key(branchId), JSON.stringify(attempt))
  } catch {
    /* kept in memory only */
  }
  return attempt.ref
}

/** Forgets the attempt once the server has answered, either way. */
export function endAttempt(branchId: string): void {
  memory.delete(branchId)
  try {
    localStorage.removeItem(key(branchId))
  } catch {
    /* nothing to remove */
  }
}
