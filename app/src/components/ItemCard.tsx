import { Minus, Phone, Plus } from 'lucide-react'
import type { MenuItem } from '@/lib/catalog'
import { formatEGP } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ItemImage } from './ItemImage'

const BADGE_COLORS = { a: 'bg-badge-a text-white', b: 'bg-badge-b text-foreground', c: 'bg-badge-c text-white' }
const round = 'relative z-10 grid shrink-0 place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

interface Props {
  item: MenuItem
  phone: string
  /** Opens the item: photo, description, sizes, note. */
  onAdd: () => void
  priority?: boolean
  /** How many are in the cart, and one-press changes. Only for items with a single size. */
  qty?: number
  onChange?: (delta: 1 | -1) => void
  /** A smaller «+» that sits on the photo; it still answers a 44px touch. */
  small?: boolean
}

function Price({ item, className }: { item: MenuItem; className?: string }) {
  const prices = item.sizes.map((size) => size.price)
  const lowest = Math.min(...prices)
  return (
    <p className={cn('min-w-0 text-sm leading-5 font-extrabold text-brand-text tabular-nums', className)}>
      {prices.some((price) => price !== lowest) ? <span className="font-semibold">من </span> : null}
      {formatEGP(lowest)}
    </p>
  )
}

/** «+» adds one straight away when there is one size; otherwise it opens the sizes. Turns into − n + once added. */
function AddControl({ item, phone, onAdd, qty = 0, onChange, small }: Props) {
  if (item.advanceNoticeHours) {
    return (
      <a href={`tel:${phone}`} className="relative z-10 inline-flex h-11 shrink-0 items-center gap-1 rounded-full bg-control px-3 text-[13px] font-bold ring-1 ring-border outline-none hover:bg-gold-soft focus-visible:ring-3 focus-visible:ring-ring/50">
        <Phone className="size-4" aria-hidden="true" /> احجز <span className="sr-only">{item.name}</span>
      </a>
    )
  }
  const quick = item.sizes.length === 1 && onChange
  const counting = Boolean(quick) && qty > 0
  const height = small ? "h-9 after:absolute after:-inset-1 after:content-['']" : 'h-11'
  // «+» stays the same button before and after the first press, so the keyboard keeps its place.
  return (
    <span className={cn('relative z-10 inline-flex shrink-0 items-center rounded-full', small ? 'h-9 shadow-[0_2px_8px_rgb(30_20_13/0.45)]' : 'h-11', counting && 'bg-brand')}>
      {quick && counting ? (
        <>
          <button
            type="button"
            aria-label={`تقليل ${item.name}`}
            onClick={(e) => {
              if (qty === 1) (e.currentTarget.parentElement?.lastElementChild as HTMLElement | null)?.focus()
              quick(-1)
            }}
            className={cn(round, height, small ? 'w-8' : 'w-9', 'text-gold-hi')}
          >
            <Minus className="size-4 stroke-[2.6]" aria-hidden="true" />
          </button>
          <span className="min-w-5 text-center text-[15px] font-extrabold text-band-ink tabular-nums" aria-live="polite">{qty}</span>
        </>
      ) : null}
      <button
        key="plus"
        type="button"
        aria-label={`${counting ? 'زيادة' : 'أضف'} ${item.name}`}
        onClick={() => (quick ? quick(1) : onAdd())}
        className={cn(round, height, 'text-gold-hi', counting ? (small ? 'w-8' : 'w-9') : cn(small ? 'w-9' : 'w-11', 'bg-linear-to-br from-[#3a271a] to-brand hover:to-brand-pressed'))}
      >
        <Plus className={cn('stroke-[2.6]', counting ? 'size-4' : 'size-[18px]')} aria-hidden="true" />
      </button>
    </span>
  )
}

/** The name opens the dish and stretches over the card. Dishes booked ahead cannot be opened or added, only called for. */
function Name({ item, onAdd }: Pick<Props, 'item' | 'onAdd'>) {
  if (item.advanceNoticeHours) return item.name
  return <button type="button" onClick={onAdd} className="text-start outline-none after:absolute after:inset-0 after:content-['']">{item.name}</button>
}
function Notice({ item }: Pick<Props, 'item'>) {
  return item.advanceNoticeHours ? <p className="basis-full text-xs leading-4 font-semibold text-brand-text">بالحجز المسبق قبل {item.advanceNoticeHours} ساعة عبر الهاتف</p> : null
}

/** A dish: the photo runs to the card's edges. The card opens the dish; «+» adds it. */
export function ItemCard(props: Props) {
  const { item, onAdd, priority = false, qty = 0 } = props
  return (
    <li className="relative flex flex-col overflow-hidden rounded-[20px] bg-card shadow-card has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
      <ItemImage src={item.thumb ?? item.image} priority={priority} name={item.name} category={item.category} className="aspect-[1/0.72]" iconClassName="size-11 md:size-12" />
      {item.badge ? <span className={cn('absolute start-3 top-3 rounded-full px-2.5 py-1 text-[11px] leading-[14px] font-bold', BADGE_COLORS[item.badge.style])}>{item.badge.text}</span> : null}
      <div className="flex grow flex-wrap content-between items-center gap-x-1 gap-y-1 px-3 pt-2 pb-2.5">
        <p className="min-w-0 basis-full font-naskh text-[18px] leading-[26px] font-bold">
          <Name item={item} onAdd={onAdd} />
        </p>
        {/* Beside «− n +» a long price drops to its own line instead of running under it. */}
        <Price item={item} className={cn('flex-1', qty > 0 && 'min-w-fit whitespace-nowrap')} />
        <AddControl {...props} />
        <Notice item={item} />
      </div>
    </li>
  )
}

/** Sides, salads, starters and drinks: the same card made small, three in a row on a phone, with «+» on the photo. */
export function SmallCard(props: Props) {
  const { item, onAdd } = props
  return (
    <li className="relative flex flex-col overflow-hidden rounded-[18px] bg-card shadow-card has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
      <div className="relative">
        <ItemImage src={item.thumb ?? item.image} name={item.name} category={item.category} className="aspect-[1/0.92]" iconClassName="size-9 -translate-y-2 md:size-11" />
        <span className="absolute end-1.5 bottom-1.5 flex">
          <AddControl {...props} small />
        </span>
      </div>
      <div className="flex grow flex-col justify-between gap-0.5 px-2.5 pt-1.5 pb-2">
        <p className="font-naskh text-[16px] leading-[22px] font-bold">
          <Name item={item} onAdd={onAdd} />
        </p>
        <Price item={item} className="text-[13px]" />
        <Notice item={item} />
      </div>
    </li>
  )
}

/** A dish the restaurant wants to sell: a wide photo with its name on it. */
export function PickCard({ item, onAdd, priority }: { item: MenuItem; onAdd: () => void; priority?: boolean }) {
  return (
    <li className="relative isolate aspect-[1.5] w-[72%] shrink-0 snap-start overflow-hidden rounded-[22px] bg-band shadow-cta md:w-[300px]">
      <img src={item.image} alt="" loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} decoding="async" className="absolute inset-0 -z-20 size-full object-cover" />
      <span className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgb(30_20_13/0.94)_8%,rgb(30_20_13/0.6)_32%,transparent_60%)]" aria-hidden="true" />
      <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-2 text-band-ink">
        <p className="font-naskh text-[21px] leading-8 font-bold">
          <Name item={item} onAdd={onAdd} />
        </p>
        <Price item={item} className="shrink-0 pb-1 text-[15px] text-gold-hi" />
      </div>
    </li>
  )
}
