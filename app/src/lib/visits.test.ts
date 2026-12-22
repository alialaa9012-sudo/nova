import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const logVisit = vi.fn<(id: string, step: string, branch?: string) => Promise<void>>()
vi.mock('./api', () => ({ api: { logVisit: (id: string, step: string, branch?: string) => logVisit(id, step, branch) } }))
const { recordStep } = await import('./visits')

const stored = () => JSON.parse(localStorage.getItem('km.visit.v1')!) as { done: string[]; waiting?: Record<string, number> }

beforeEach(() => {
  localStorage.clear()
  logVisit.mockReset()
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

describe('recording visit steps', () => {
  it('marks a step done only once the server has it, retrying a failed send', async () => {
    logVisit.mockRejectedValueOnce(new Error('offline')).mockResolvedValue()
    recordStep('menu', 'ashry')
    await vi.advanceTimersByTimeAsync(0)
    expect(stored().done).toEqual([])
    await vi.advanceTimersByTimeAsync(3_000)
    expect(logVisit).toHaveBeenCalledTimes(2)
    expect(stored().done).toEqual(['menu|ashry'])
    // Once confirmed it is never sent again.
    recordStep('menu', 'ashry')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(logVisit).toHaveBeenCalledTimes(2)
  })

  it('sends a step that failed earlier when the connection returns, and gives up after a few tries', async () => {
    logVisit.mockRejectedValue(new Error('offline'))
    recordStep('cart', 'zagazig')
    await vi.advanceTimersByTimeAsync(30_000)
    expect(logVisit).toHaveBeenCalledTimes(3)
    logVisit.mockResolvedValue()
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(stored().done).toEqual(['cart|zagazig'])

    logVisit.mockRejectedValue(new Error('offline'))
    recordStep('checkout', 'zagazig')
    for (let i = 0; i < 6; i++) {
      window.dispatchEvent(new Event('online'))
      await vi.advanceTimersByTimeAsync(30_000)
    }
    expect(logVisit.mock.calls.filter((c) => c[1] === 'checkout')).toHaveLength(4)
  })
})
