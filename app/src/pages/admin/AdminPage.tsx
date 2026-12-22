import { BellRing, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Field } from '@/components/Field'
import { SelectInput } from '@/components/SelectInput'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useNow } from '@/hooks/useNow'
import { api, errorMessage, type Order } from '@/lib/api'
import { askNotify, notify, notifyPermission, onSoundChange, playBeep, soundReady, startRinging, stopRinging, unlockSound, unlockSoundOnGesture } from '@/lib/alerts'
import { branches, getBranch } from '@/lib/catalog'
import { cairoDate, formatCairoTime, formatDateAr, formatEGP } from '@/lib/format'
import { isOpenStatus, nextStatus, statusLabel, type OrderStatus } from '@/lib/orderStatus'
import { toAsciiDigits } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { AdminNav } from './AdminNav'
import { CancelDialog } from './CancelDialog'
import { OrderCard } from './OrderCard'
import { OrderDetailsSheet } from './OrderDetailsSheet'
import { cleanOrderNumber, orderLabel } from '@/lib/orderNumber'
import { STALE_MS, useBoardOrders } from './useBoardOrders'

type Filter = OrderStatus | 'all'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'new', label: 'جديد' },
  { value: 'preparing', label: 'جاري التجهيز' },
  { value: 'out_for_delivery', label: 'خرج / جاهز للاستلام' },
  { value: 'delivered', label: 'تم التسليم' },
  { value: 'cancelled', label: 'ملغي' },
  { value: 'all', label: 'الكل' },
]

/** A filter field as three rows of the filter grid: label (pushed down to its box), box, caption. */
const FIELD_CELL = 'row-span-3 grid-rows-subgrid [&>label]:self-end'

export function AdminPage() {
  const now = useNow(15_000)
  const today = cairoDate(now)
  // null follows today (also across midnight); a day the agent picked stays; '' is all days.
  const [picked, setPicked] = useState<string | null>(null)
  const date = picked ?? today
  const [branchFilter, setBranchFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('new')
  const [detailId, setDetailId] = useState<string | null>(null)
  const [cancelId, setCancelId] = useState<string | null>(null)
  const [sound, setSound] = useState(soundReady)
  const [permission, setPermission] = useState(notifyPermission)

  const announce = useCallback((waiting: Order[]) => {
    toast.success(`طلب جديد: ${waiting.map((o) => orderLabel(o.number)).join('، ')}`)
    if (document.hidden || !document.hasFocus()) {
      for (const o of waiting) {
        const where = `${getBranch(o.branchId)?.name ?? ''} · ${o.orderType === 'delivery' ? 'توصيل' : 'استلام'}`
        notify(`طلب جديد ${orderLabel(o.number)}`, `${where} · ${formatEGP(o.totals.total)}`, o.id)
      }
    }
  }, [])
  const { orders, loadedDate, truncated, sync, reload, upsert } = useBoardOrders(date, announce)

  // A click or key press anywhere unlocks sound. The reminder bar stays until its own button is used:
  // removing it mid-click would move the page under the pointer and the click would land elsewhere.
  useEffect(() => unlockSoundOnGesture(), [])
  useEffect(() => onSoundChange(setSound), [])

  // The board rings for as long as any order is still waiting to be accepted, on every screen that
  // shows it, and stops once each one is accepted or cancelled (here or on another screen).
  const waitingCount = orders.filter((o) => o.status === 'new').length
  const ringing = waitingCount > 0
  useEffect(() => {
    if (!ringing) return
    startRinging()
    const topUp = setInterval(startRinging, 60_000)
    return () => {
      clearInterval(topUp)
      stopRinging()
    }
  }, [ringing])

  // When an accepted order's time is up the database moves it on within a minute; the board asks
  // for it as soon as its own clock gets there, so the card moves without waiting.
  const asked = useRef(new Set<string>())
  const dueIds = orders
    .filter((o) => o.status === 'preparing' && o.readyBy && Date.parse(o.readyBy) <= now.getTime())
    .map((o) => o.id)
    .join(',')
  useEffect(() => {
    const fresh = dueIds.split(',').filter((id) => id && !asked.current.has(id))
    if (fresh.length === 0) return
    for (const id of fresh) asked.current.add(id)
    void api.advanceDueOrders().catch(() => undefined)
  }, [dueIds])

  async function enableAlerts() {
    setSound(await unlockSound())
    setPermission(await askNotify())
    playBeep()
  }

  const q = cleanOrderNumber(toAsciiDigits(query))
  // On today's board, unfinished orders of earlier days stay in the queues until someone closes them.
  const carried = (o: Order) => picked === null && o.date < today && isOpenStatus(o.status)
  const inScope = orders.filter(
    (o) =>
      (branchFilter === 'all' || o.branchId === branchFilter) &&
      (!date || o.date === date || carried(o)) &&
      (!q || o.number.includes(q) || o.phone.includes(q)),
  )
  const carriedCount = orders.filter(carried).length
  const hiddenWaiting = waitingCount - inScope.filter((o) => o.status === 'new').length
  const loading = loadedDate !== date
  const stale = sync.failures >= 2 || (sync.lastOk !== null && now.getTime() - sync.lastOk > STALE_MS)

  function showEverythingWaiting() {
    setPicked(null)
    setBranchFilter('all')
    setQuery('')
    setFilter('new')
  }
  const countOf = (f: Filter) => (f === 'all' ? inScope.length : inScope.filter((o) => o.status === f).length)
  // Work queues show the longest-waiting order first; history views show the latest first.
  const oldestFirst = filter === 'new' || filter === 'preparing' || filter === 'out_for_delivery'
  const visible = (filter === 'all' ? inScope : inScope.filter((o) => o.status === filter))
    .slice()
    .sort((a, b) => (oldestFirst ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt)))
  const detail = orders.find((o) => o.id === detailId) ?? null
  const cancelling = orders.find((o) => o.id === cancelId) ?? null

  async function advance(order: Order) {
    const next = nextStatus(order.status)
    if (!next) return
    try {
      upsert(await api.setStatus(order.id, next))
      toast.success(`طلب ${orderLabel(order.number)}: ${statusLabel(next, order.orderType)}`)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function cancel(order: Order, reason: string) {
    try {
      upsert(await api.setStatus(order.id, 'cancelled', reason))
      setCancelId(null)
      toast.success(`أُلغي الطلب ${orderLabel(order.number)}`)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <>
      <title>{`${waitingCount > 0 ? `(${waitingCount}) طلب جديد · ` : ''}لوحة الكول سنتر | خليها مشاوي`}</title>
      <AdminNav />
      <main id="content" tabIndex={-1} className="outline-none mx-auto grid max-w-[1320px] gap-4 px-5 pt-4 pb-8 md:px-6 lg:px-8">
        {/* The tab already names the screen and the banner already says it is a demo. */}
        <h1 className="sr-only">الطلبات</h1>
        {!sound || permission === 'default' ? (
          <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[20px] bg-warning-soft px-4 py-3 text-sm font-semibold text-warning-ink ring-1 ring-warning-ink/20">
            <BellRing aria-hidden className="size-5 shrink-0" />
            <p className="min-w-48 flex-1">فعّل الصوت والتنبيهات عشان ما يفوتكش طلب جديد، حتى لو إنت على صفحة تانية.</p>
            <Button className="h-11 px-5 max-sm:w-full" onClick={() => void enableAlerts()}>
              تفعيل الصوت والتنبيهات
            </Button>
          </div>
        ) : null}
        {stale ? (
          <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[20px] bg-danger-soft px-4 py-3 text-sm font-semibold text-danger-ink ring-1 ring-danger/30">
            <WifiOff aria-hidden className="size-5 shrink-0" />
            <p className="min-w-48 flex-1">
              الاتصال متقطع، والطلبات اللي قدامك ممكن تكون قديمة.
              {sync.lastOk ? ` آخر تحديث ${formatCairoTime(new Date(sync.lastOk).toISOString())}.` : ''}
            </p>
            <Button variant="outline" className="h-11 px-5 max-sm:w-full" onClick={reload}>
              حاول التحديث الآن
            </Button>
          </div>
        ) : null}
        {hiddenWaiting > 0 ? (
          <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[20px] bg-warning-soft px-4 py-3 text-sm font-semibold text-warning-ink ring-1 ring-warning-ink/20">
            <p className="min-w-48 flex-1">فيه {hiddenWaiting} طلب جديد مستني القبول ومش ظاهر بالتصفية الحالية.</p>
            <Button variant="outline" className="h-11 px-5 max-sm:w-full" onClick={showEverythingWaiting}>
              اعرض الطلبات الجديدة
            </Button>
          </div>
        ) : null}
        {carriedCount > 0 ? (
          <p role="status" className="rounded-[20px] bg-warning-soft px-4 py-3 text-sm font-semibold text-warning-ink ring-1 ring-warning-ink/20">
            فيه {carriedCount} طلب من يوم سابق لسه ما اتقفلش. ظاهر هنا وعليه تاريخه.
          </p>
        ) : null}
        {/* One grid for labels, boxes and status buttons. Each field is a subgrid of three rows (label, box,
            caption), so the boxes stay on one line even when a label wraps or only the date has a caption.
            The status buttons sit beside the boxes from 1280px and on their own row below that; on phones that row
            scrolls sideways so the orders start higher. */}
        <div className="grid grid-cols-2 gap-x-3 rounded-[20px] bg-card p-4 shadow-card sm:grid-cols-3 xl:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
          <Field id="f-branch" label="الفرع" className={FIELD_CELL}>
            <SelectInput id="f-branch" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
              <option value="all">كل الفروع</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field id="f-date" label="التاريخ" className={FIELD_CELL}>
            <Input id="f-date" type="date" value={date} onChange={(e) => setPicked(e.target.value === today ? null : e.target.value)} aria-describedby="f-date-ar" />
            <p id="f-date-ar" className="text-xs font-semibold text-muted-foreground">
              {date ? formatDateAr(date) : 'كل الأيام'}
              {picked !== null ? (
                <button type="button" onClick={() => setPicked(null)} className="ms-2 inline-flex min-h-6 items-center font-extrabold text-brand-text underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  رجوع لليوم
                </button>
              ) : null}
            </p>
          </Field>
          <Field id="f-search" label="بحث برقم الطلب أو الموبايل" className={cn(FIELD_CELL, 'col-span-2 mt-3 sm:col-span-1 sm:mt-0')}>
            <Input id="f-search" type="search" dir="ltr" className="text-end" value={query} onChange={(e) => setQuery(e.target.value)} />
          </Field>
          <div role="group" aria-label="تصفية حسب الحالة" className="col-span-full mt-1.5 flex flex-wrap gap-2 max-sm:-mx-4 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-4 max-sm:py-1 max-sm:[scrollbar-width:none] xl:col-span-1 xl:col-start-4 xl:row-start-2 xl:mt-0 xl:self-center">
            {FILTERS.map((f) => (
              <Button
                key={f.value}
                variant="outline"
                // Dark when active, so staff filters never look like the orange customer actions.
                className={cn('h-11 shrink-0 bg-control px-4 text-[13px] font-semibold shadow-none', filter === f.value && 'bg-brand bg-none text-band-ink ring-1 ring-gold hover:bg-brand active:bg-brand')}
                aria-pressed={filter === f.value}
                onClick={() => setFilter(f.value)}
              >
                {f.label} ({countOf(f.value)})
              </Button>
            ))}
          </div>
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs font-semibold text-muted-foreground">
          <span>{sync.lastOk ? `آخر تحديث ${formatCairoTime(new Date(sync.lastOk).toISOString())}` : 'لم يكتمل أي تحديث بعد'}</span>
          <span aria-hidden="true">·</span>
          <span>{sound ? 'صوت التنبيه جاهز' : 'صوت التنبيه غير مفعّل'}</span>
          {sound ? (
            <button type="button" onClick={playBeep} className="min-h-8 font-extrabold text-brand-text underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              جرّب الجرس
            </button>
          ) : null}
          {permission === 'denied' ? <span>· إشعارات الكمبيوتر مرفوضة من المتصفح، اعتمد على الجرس</span> : null}
        </p>
        {truncated ? <p className="px-1 text-xs font-semibold text-muted-foreground">يعرض أحدث 1000 طلب فقط. اختر تاريخاً لرؤية يوم أقدم.</p> : null}
        {loading && sync.failures > 0 ? (
          <div role="alert" className="grid justify-items-center gap-3 rounded-[20px] bg-card p-8 text-center shadow-card">
            <p className="font-bold">تعذّر تحميل الطلبات. تأكد من الإنترنت.</p>
            <Button variant="outline" className="h-11 px-5" onClick={reload}>
              حاول مرة أخرى
            </Button>
          </div>
        ) : loading ? (
          <p aria-busy="true">جاري تحميل الطلبات…</p>
        ) : visible.length === 0 ? (
          <p className="rounded-[20px] bg-card p-8 text-center text-muted-foreground shadow-card">لا توجد طلبات بهذه التصفية.</p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2 min-[90rem]:grid-cols-3" aria-label="قائمة الطلبات">
            {visible.map((o) => (
              <li key={o.id}>
                <OrderCard order={o} now={now} showDate={o.date !== date} onAdvance={() => void advance(o)} onCancel={() => setCancelId(o.id)} onOpen={() => setDetailId(o.id)} />
              </li>
            ))}
          </ul>
        )}
      </main>
      {detail ? (
        <OrderDetailsSheet order={detail} onSaved={upsert} onClose={() => setDetailId(null)} onAdvance={() => void advance(detail)} onCancel={() => setCancelId(detail.id)} />
      ) : null}
      {cancelling ? (
        <CancelDialog key={cancelling.id} order={cancelling} onClose={() => setCancelId(null)} onConfirm={(reason) => void cancel(cancelling, reason)} />
      ) : null}
    </>
  )
}
