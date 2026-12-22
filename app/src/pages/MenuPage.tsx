import { ArrowRight, Clock, LayoutGrid, Search, ShoppingBag, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { CartSheet } from '@/components/CartSheet'
import { CategoryBar } from '@/components/CategoryBar'
import { CategorySheet } from '@/components/CategorySheet'
import { ItemCard, PickCard, SmallCard } from '@/components/ItemCard'
import { ItemSheet } from '@/components/ItemSheet'
import { OpenBadge } from '@/components/OpenBadge'
import { PromoStrip } from '@/components/PromoStrip'
import { headerButton } from '@/components/header-styles'
import { Button } from '@/components/ui/button'
import { useActiveSection } from '@/hooks/useActiveSection'
import { useNow } from '@/hooks/useNow'
import { PAUSED_MESSAGE, usePaused } from '@/hooks/usePaused'
import { cartCount, cartSubtotal, lineKey } from '@/lib/cart'
import { getPicks, LIGHT } from '@/lib/picks'
import { brand, getMenu, getMenuStrip, type MenuItem } from '@/lib/catalog'
import { formatEGP } from '@/lib/format'
import { formatTimeAr, getOpenStatus } from '@/lib/hours'
import { matchesSearch, searchKey } from '@/lib/text'
import { cn } from '@/lib/utils'
import { useBranch } from '@/state/branch-context'
import { useCart } from '@/state/cart-context'
import { recordStep } from '@/lib/visits'

/** The gold diamonds and hairlines around a section title. */
function SectionTitle({ id, children }: { id: string; children: string }) {
  const line = 'h-px max-w-[90px] flex-1 from-gold to-transparent'
  const diamond = 'size-[7px] shrink-0 rotate-45 bg-gold'
  return (
    <div className="flex items-center justify-center gap-2 pt-4 pb-2.5 lg:pt-5 lg:pb-3.5">
      <span className={`${line} bg-linear-to-r`} aria-hidden="true" />
      <span className={diamond} aria-hidden="true" />
      <h2 id={id} className="px-1.5 text-[21px] leading-8 font-extrabold lg:text-[28px] lg:leading-10">
        {children}
      </h2>
      <span className={diamond} aria-hidden="true" />
      <span className={`${line} bg-linear-to-l`} aria-hidden="true" />
    </div>
  )
}

/** The menu search, with its own clear button. */
function SearchField({ query, setQuery }: { query: string; setQuery: (q: string) => void }) {
  return (
    <>
      <Search className="pointer-events-none absolute start-4 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        type="search"
        aria-label="ابحث عن صنف"
        placeholder="ابحث عن صنف…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="peer h-11 w-full rounded-2xl bg-card ps-11 pe-12 text-base ring-1 ring-border outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-gold lg:h-[54px] lg:bg-control"
      />
      {query ? (
        <button
          type="button"
          onClick={(e) => {
            setQuery('')
            ;(e.currentTarget.previousElementSibling as HTMLInputElement | null)?.focus()
          }}
          className="absolute end-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted-foreground outline-none hover:bg-gold-soft hover:text-foreground focus-visible:ring-2 focus-visible:ring-gold"
        >
          <X className="size-5" aria-hidden="true" />
          <span className="sr-only">مسح البحث</span>
        </button>
      ) : null}
    </>
  )
}

export function MenuPage() {
  const branch = useBranch()
  const now = useNow()
  const menu = useMemo(() => getMenu(branch.id), [branch.id])
  const { lines, dispatch } = useCart()
  const [selected, setSelected] = useState<MenuItem | null>(null)
  // Arriving from «اطلب مرة أخرى»: the items are already in the cart, so it opens straight away.
  const location = useLocation()
  const navigate = useNavigate()
  const reordered = (location.state as { reordered?: { added: number; missing: string[] } } | null)?.reordered
  const [cartOpen, setCartOpen] = useState(() => Boolean(reordered))
  useEffect(() => recordStep('menu', branch.id), [branch.id])
  const reviewCount = lines.filter((l) => l.review).length
  useEffect(() => {
    if (reviewCount) toast('المنيو اتغير. فيه صنف في سلتك محتاج تراجعه.', { id: 'cart-review' })
  }, [reviewCount])
  const paused = usePaused().includes(branch.id)
  useEffect(() => {
    if (!reordered) return
    navigate(location.pathname, { replace: true, state: null }) // a reload must not reopen it
    if (reordered.missing.length) toast(`غير متاح الآن: ${reordered.missing.join('، ')}`)
  }, [reordered, navigate, location.pathname])
  const [query, setQuery] = useState('')
  const [sectionsOpen, setSectionsOpen] = useState(false)
  const picks = useMemo(() => getPicks(branch.id), [branch.id])
  const sticky = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const [stickyHeight, setStickyHeight] = useState(56)
  // Once the logo and the search have scrolled away, a slim branch row joins the sticky categories.
  const [collapsed, setCollapsed] = useState(false)

  const wanted = searchKey(query)
  const shown = useMemo(
    () =>
      wanted
        ? menu.map((c) => ({ ...c, items: c.items.filter((i) => matchesSearch(i.name, query)) })).filter((c) => c.items.length > 0)
        : menu,
    [menu, wanted, query],
  )
  const sectionIds = useMemo(() => shown.map((c) => c.id), [shown])
  const offset = stickyHeight + 8
  const [activeId, selectSection] = useActiveSection(sectionIds, offset)

  // The category bar's real height decides where a section lands under the sticky bars.
  useEffect(() => {
    const el = sticky.current
    if (!el || typeof ResizeObserver !== 'function') return
    const observer = new ResizeObserver(() => setStickyHeight(el.offsetHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const el = top.current
    if (!el || typeof IntersectionObserver !== 'function') return
    const observer = new IntersectionObserver(([entry]) => setCollapsed(!entry.isIntersecting))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const status = getOpenStatus(branch.hours, now, branch.timezone)
  const closedMessage = paused
    ? PAUSED_MESSAGE
    : status.isOpen
    ? null
    : `الفرع مغلق الآن${status.opensAt ? `، ويفتح ${formatTimeAr(status.opensAt)}` : ''}. تقدر تجهز طلبك وتأكده في مواعيد العمل.`
  const cartButton = (size: string) => (
    <button type="button" className={`${headerButton} ${size} bg-linear-to-br from-[#3a271a] to-brand text-gold-hi ring-0 hover:to-brand-pressed`} onClick={openCart}>
      <ShoppingBag className="size-5" aria-hidden="true" />
      {/* Name read aloud = «السلة (n)», and it includes the visible number (voice control says what it sees). */}
      <span className="sr-only">السلة (</span>
      {count > 0 ? (
        <span className="absolute -start-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-background bg-gold-hi px-1 text-[11px] leading-[14px] font-extrabold text-brand">
          {count}
        </span>
      ) : (
        <span className="sr-only">0</span>
      )}
      <span className="sr-only">)</span>
    </button>
  )
  // Lines waiting for review stay counted, so a cart holding only those can still be opened.
  const count = cartCount(lines) + lines.filter((l) => l.review).length

  function openCart() {
    toast.dismiss() // an "added to cart" message would sit on top of the cart total
    setCartOpen(true)
  }

  /** One press adds or removes one of a single-size dish. */
  function change(item: MenuItem, delta: 1 | -1) {
    const size = item.sizes[0]
    const line = lines.find((l) => l.sizeId === size.id && !l.note && !l.review)
    if (line) {
      const key = lineKey(line)
      dispatch(line.qty + delta < 1 ? { type: 'remove', key } : { type: 'setQty', key, qty: line.qty + delta })
    } else if (delta === 1) {
      dispatch({ type: 'add', qty: 1, line: { sizeId: size.id, itemId: item.id, name: item.name, sizeLabel: size.label, unitPrice: size.price, idv: 2 } })
      recordStep('cart', branch.id)
    }
  }
  const quickProps = (item: MenuItem) => ({
    item,
    phone: branch.phones[0],
    onAdd: () => setSelected(item),
    qty: lines.find((l) => l.sizeId === item.sizes[0].id && !l.note && !l.review)?.qty ?? 0,
    onChange: (delta: 1 | -1) => change(item, delta),
  })

  function goToSection(id: string) {
    selectSection(id)
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById(id)?.scrollIntoView?.({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
  }

  return (
    <>
      <title>{`منيو فرع ${branch.name} | خليها مشاوي`}</title>
      <header ref={top} className="mx-auto max-w-[1240px] min-[1700px]:max-w-[1480px] px-4 md:px-6 lg:px-8">
        {/* Phones: back, logo, branch and cart on one row with the search under it. From 1024px the search sits in that row. */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 pt-2.5 pb-1.5 max-[359px]:gap-x-1.5 lg:flex-nowrap lg:gap-x-4 lg:pt-3.5">
          <Link to="/" className={headerButton}>
            <ArrowRight className="size-5" aria-hidden="true" />
            <span className="sr-only">كل الفروع</span>
          </Link>
          <img src={brand.logoUrl} alt="خليها مشاوي" width={brand.logoWidth} height={brand.logoHeight} className="h-[50px] w-auto shrink-0 lg:h-[76px]" />
          <div className="grid min-w-0 justify-items-start border-s border-border ps-2.5 leading-tight lg:hidden">
            <span className="text-xs font-bold text-muted-foreground" aria-hidden="true">فرع</span>
            <span className="max-w-full truncate font-naskh text-lg font-bold" aria-hidden="true">{branch.name}</span>
            <OpenBadge branch={branch} now={now} paused={paused} className="mt-0.5 bg-transparent p-0 ring-0" />
          </div>
          <div className="relative order-last basis-full lg:order-none lg:basis-auto lg:max-w-[520px] lg:flex-1 lg:mx-auto">
            <SearchField query={query} setQuery={setQuery} />
          </div>
          <div className="ms-auto lg:ms-0">{cartButton('')}</div>
        </div>
        <div className="flex items-center gap-3.5 lg:mt-1.5">
          <h1 className="sr-only lg:not-sr-only lg:text-[34px] lg:leading-[48px] lg:font-extrabold">
            <span className="sr-only">منيو </span>فرع {branch.name}
          </h1>
          <OpenBadge branch={branch} now={now} paused={paused} className="hidden px-3.5 py-1.5 text-[13px] lg:inline-flex" />
        </div>
      </header>
      <main id="content" tabIndex={-1} className="outline-none mx-auto max-w-[1240px] min-[1700px]:max-w-[1480px] px-4 pb-28 md:px-6 lg:px-8">
        {closedMessage ? (
          <p role="status" className="mt-2 flex items-start gap-2.5 rounded-2xl bg-gold-soft px-3.5 py-3 text-[13px] leading-6 font-bold text-[#4a3420] ring-1 ring-gold">
            <Clock className="mt-0.5 size-[18px] shrink-0 text-gold-deep" aria-hidden="true" />
            {closedMessage}
          </p>
        ) : null}
        {branch.charges.tax_percent > 0 ? (
          <p className="mt-2 text-[13px] leading-5 font-semibold text-muted-foreground">
            الأسعار لا تشمل ضريبة {branch.charges.tax_percent}٪، وتُضاف عند إتمام الطلب.
          </p>
        ) : null}
        <PromoStrip strip={getMenuStrip(branch.id)} />
        {!wanted && picks.length > 0 ? (
          <section aria-label="من اختيارنا" className="pt-2.5">
            <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:-mx-6 md:scroll-px-6 md:px-6 lg:mx-0 lg:scroll-px-0 lg:gap-3.5 lg:px-0">
              {picks.map((item, i) => (
                <PickCard key={item.id} item={item} onAdd={() => setSelected(item)} priority={i === 0} />
              ))}
            </ul>
          </section>
        ) : null}
        <div ref={sticky} className="sticky top-[env(safe-area-inset-top,0px)] z-20 -mx-4 mt-1 bg-background/95 px-4 backdrop-blur-sm md:-mx-6 md:px-6 lg:mx-0 lg:px-0">
          {collapsed ? (
            <div className="flex items-center gap-2.5 pt-2 lg:hidden">
              <Link to="/" className={`${headerButton} size-[38px] rounded-xl after:absolute after:-inset-[3px] after:content-['']`}>
                <ArrowRight className="size-[18px]" aria-hidden="true" />
                <span className="sr-only">كل الفروع</span>
              </Link>
              <p className="min-w-0 flex-1 truncate font-naskh text-lg font-bold">فرع {branch.name}</p>
              {cartButton("size-[38px] rounded-xl after:absolute after:-inset-[3px] after:content-['']")}
            </div>
          ) : null}
          <div className="flex items-start gap-1 lg:block">
            <button type="button" onClick={() => setSectionsOpen(true)} className="mt-[15px] grid size-11 shrink-0 place-items-center rounded-2xl bg-control text-brand-text outline-none hover:bg-gold-soft focus-visible:ring-3 focus-visible:ring-ring/50 lg:hidden">
              <LayoutGrid className="size-5" aria-hidden="true" />
              <span className="sr-only">كل الأقسام</span>
            </button>
            <div className="-me-4 min-w-0 flex-1 overflow-hidden ps-3 md:-me-6 lg:m-0 lg:overflow-visible lg:p-0">
              <CategoryBar categories={shown} activeId={activeId} onSelect={goToSection} />
            </div>
          </div>
          {collapsed ? <div className="-mx-4 h-px bg-border md:-mx-6 lg:hidden" /> : null}
        </div>
        {shown.length === 0 ? (
          <div className="grid justify-items-center gap-3 py-10 text-center">
            <p className="text-muted-foreground">لا يوجد صنف بهذا الاسم.</p>
            <Button variant="outline" onClick={() => setQuery('')}>
              مسح البحث
            </Button>
          </div>
        ) : null}
        {shown.map((category, ci) => (
          <section key={category.id} id={category.id} aria-labelledby={`${category.id}-title`}
            // On phones the slim branch row joins the bar once the page scrolls, so an instant jump from the top allows for it (a smooth one ends after the row is in).
            className={cn('last:min-h-[calc(100dvh-170px)]', !collapsed && 'motion-reduce:max-lg:[--slim:46px]')}
            style={{ scrollMarginTop: `calc(${offset}px + var(--slim, 0px))` }}
          >
            <SectionTitle id={`${category.id}-title`}>{category.name}</SectionTitle>
            {LIGHT.includes(category.name) ? (
              <ul className="grid grid-cols-3 gap-2 max-[339px]:grid-cols-2 md:grid-cols-5 md:gap-3 lg:grid-cols-6 xl:grid-cols-8">
                {category.items.map((item) => (
                  <SmallCard key={item.id} {...quickProps(item)} />
                ))}
              </ul>
            ) : (
              <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3 lg:grid-cols-5 lg:gap-3.5 xl:grid-cols-6">
                {category.items.map((item, ii) => (
                  <ItemCard key={item.id} {...quickProps(item)} priority={ci === 0 && ii < 2} />
                ))}
              </ul>
            )}
          </section>
        ))}
      </main>

      {count > 0 ? (
        <div className="pointer-events-none fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom,0px))] z-30 flex justify-center">
          <button
            type="button"
            onClick={openCart}
            className="pointer-events-auto flex h-[54px] items-center gap-2.5 rounded-full bg-linear-to-l from-[#d8b57a] to-gold ps-2 pe-2 text-[15px] font-extrabold whitespace-nowrap text-brand shadow-[0_12px_26px_rgb(120_85_40/0.35)] outline-none hover:to-gold-deep focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-offset-2 lg:h-[58px] lg:min-w-[420px] lg:justify-between"
          >
            <span className="relative grid size-10 place-items-center rounded-full bg-brand text-gold-hi">
              <ShoppingBag className="size-5" aria-hidden="true" />
              <span aria-hidden="true" className="absolute -end-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-[11px] text-brand">
                {count}
              </span>
            </span>
            <span className="px-1">عرض السلة</span>{' '}
            <span className="sr-only">({count}) ·</span>{' '}
            <span className="rounded-full bg-brand/12 px-3.5 py-2 tabular-nums">{formatEGP(cartSubtotal(lines))}</span>
          </button>
        </div>
      ) : null}

      {selected ? (
        <ItemSheet
          key={selected.id}
          item={selected}
          onClose={() => setSelected(null)}
          onAdd={(size, qty, note) => {
            dispatch({
              type: 'add',
              qty,
              line: { sizeId: size.id, itemId: selected.id, name: selected.name, sizeLabel: size.label, unitPrice: size.price, note, idv: 2 },
            })
            recordStep('cart', branch.id)
            toast.success(`أُضيف ${selected.name}${size.label ? ` (${size.label})` : ''} إلى السلة`)
            setSelected(null)
          }}
        />
      ) : null}
      <CategorySheet
        open={sectionsOpen}
        onOpenChange={setSectionsOpen}
        categories={shown}
        onSelect={(id) => {
          setSectionsOpen(false)
          window.setTimeout(() => goToSection(id), 260)
        }}
      />
      <CartSheet open={cartOpen} onOpenChange={setCartOpen} branch={branch} closedMessage={closedMessage} />
    </>
  )
}
