// Removes what this device remembers about the customer (typed details and the last order's number
// and phone), for shared phones and computers. Orders already placed are not touched.
import { endAttempt } from './attempt'
import { branches } from './catalog'
import { clearDraft } from './checkoutDraft'
import { forgetOrder } from './lastOrder'

export function clearLocalData(): void {
  for (const branch of branches) {
    clearDraft(branch.id)
    endAttempt(branch.id)
  }
  forgetOrder()
}
