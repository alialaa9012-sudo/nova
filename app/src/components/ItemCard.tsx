import { Phone, Plus } from 'lucide-react'
import type { MenuItem } from '@/lib/catalog'
import { formatEGP } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ItemImage } from './ItemImage'

const BADGE_COLORS = { a: 'bg-badge-a text-white', b: 'bg-badge-b text-foreground', c: 'bg-badge-c text-white' }

/**
 * A menu item: its photo (or drawn sign), name and price (the lowest one, after «من», when sizes
 * differ), with a «+». Sizes appear when the item is opened. The whole card is the press target;
 * items booked ahead show a call link instead.
 */
export function ItemCard({ item, phone, onAdd, priority = false }: { item: MenuItem; phone: string; onAdd: () => void; /** First cards on screen: load their photo right away. */ priority?: boolean }) {
  const prices = item.sizes.map((size) => size.price)
  const lowestPrice = Math.min(...prices)
  const hasSeveralPrices = prices.some((price) => price !== lowestPrice)

  return (
    <li
      className={cn(
        'relative flex flex-col rounded-[20px] border border-border bg-card p-1.5 pb-2.5 shadow-card focus-within:ring-3 focus-within:ring-brand has-[button:hover]:bg-control lg:rounded-[22px]',
        'before:pointer-events-none before:absolute before:inset-[3px] before:rounded-[17px] before:border before:border-gold/25 lg:before:rounded-[19px]',
      )}
    >
      <ItemImage src={item.thumb ?? item.image} priority={priority} name={item.name} category={item.category} className="aspect-[1/0.74] rounded-[15px]" iconClassName="size-11 md:size-12" />
      {item.badge ? (
        <span className={cn('absolute start-3 top-3 rounded-full px-2.5 py-1 text-[11px] leading-[14px] font-bold', BADGE_COLORS[item.badge.style])}>{item.badge.text}</span>
      ) : null}
      {/* The name gets the card's full width; price and «+» share the bottom row. */}
      <div className="flex grow flex-wrap content-between items-center gap-x-2 gap-y-1 px-1.5 pt-2">
        <p className="min-w-0 basis-full font-naskh text-[18px] leading-[26px] font-bold">{item.name}</p>
        <p className="min-w-0 flex-1 text-sm leading-5 font-extrabold text-brand-text tabular-nums">
          {hasSeveralPrices ? <span className="font-semibold">من </span> : null}
          {formatEGP(lowestPrice)}
        </p>
        {item.advanceNoticeHours ? (
          <a
            href={`tel:${phone}`}
            className="relative z-10 inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-control px-3 text-[13px] font-bold ring-1 ring-border outline-none hover:bg-gold-soft focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Phone className="size-4" aria-hidden="true" /> احجز <span className="sr-only">{item.name}</span>
          </a>
        ) : (
          // The pseudo-element stretches over the whole card, so the card opens the item too.
          <button
            type="button"
            aria-label={`أضف ${item.name}`}
            onClick={onAdd}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-linear-to-br from-[#3a271a] to-brand text-gold-hi outline-none after:absolute after:inset-0 after:content-[''] hover:to-brand-pressed"
          >
            <Plus className="size-[18px] stroke-[2.6]" aria-hidden="true" />
          </button>
        )}
      </div>
      {item.advanceNoticeHours ? (
        <p className="px-1.5 pt-1 text-xs leading-4 font-semibold text-brand-text">بالحجز المسبق قبل {item.advanceNoticeHours} ساعة عبر الهاتف</p>
      ) : null}
    </li>
  )
}
