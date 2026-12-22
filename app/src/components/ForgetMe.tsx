import { useState } from 'react'
import { clearLocalData } from '@/lib/localData'

/** «امسح بياناتي من الجهاز»: clears what this device remembers, without cancelling any order. */
export function ForgetMe({ onCleared }: { onCleared?: () => void }) {
  const [done, setDone] = useState(false)
  return (
    <p className="mx-1.5 mt-2 text-xs leading-[18px] text-muted-foreground" role={done ? 'status' : undefined}>
      {done ? (
        'اتمسحت بياناتك من الجهاز ده. طلباتك اللي اتبعتت زي ما هي.'
      ) : (
        <>
          بياناتك محفوظة على هذا الجهاز لتسهيل طلبك القادم.{' '}
          <button
            type="button"
            className="inline-flex min-h-6 items-center font-semibold text-foreground underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            onClick={() => {
              clearLocalData()
              onCleared?.()
              setDone(true)
            }}
          >
            امسحها من الجهاز
          </button>
        </>
      )}
    </p>
  )
}
