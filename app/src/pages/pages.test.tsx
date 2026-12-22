import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { api } from '@/lib/api'
import { getMenu } from '@/lib/catalog'
import { routes } from '@/routes'

const MONDAY_NOON_CAIRO = new Date('2027-01-04T10:00:00Z')

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(MONDAY_NOON_CAIRO)
})
afterEach(() => {
  vi.useRealTimers()
})

describe('home page', () => {
  it('lists the three branches as open, each with its order link, and marks the demo mode', () => {
    renderAt('/')
    expect(screen.getByRole('heading', { level: 1, name: 'خليها مشاوي' })).toBeInTheDocument()
    expect(screen.getByText('الشوي على أصوله')).toBeInTheDocument()
    for (const name of ['فرع العاشر من رمضان', 'فرع الزقازيق', 'فرع التجمع الخامس']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument()
    }
    expect(screen.getAllByText('مفتوح حتى 12 ليلاً')).toHaveLength(3)
    expect(screen.getByRole('link', { name: 'اطلب من فرع الزقازيق' })).toHaveAttribute('href', '/branch/zagazig')
    expect(screen.getByRole('complementary', { name: 'تنبيه' })).toHaveTextContent('نسخة تجريبية')
  })

  it('shows when a closed branch opens', () => {
    vi.setSystemTime(new Date('2027-01-04T07:00:00Z')) // 09:00 Cairo
    renderAt('/')
    expect(screen.getAllByText('مغلق، يفتح 11 صباحاً')).toHaveLength(3)
  })
})

describe('ordering', () => {
  it('goes from the menu to a placed pickup order with its number and status', async () => {
    const user = userEvent.setup()
    renderAt('/branch/ashry')
    expect(screen.getByRole('heading', { level: 2, name: 'المشويات' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'أضف صدور فراخ' }))
    const sheet = await screen.findByRole('dialog', { name: 'صدور فراخ' })
    await user.click(within(sheet).getByRole('radio', { name: /^نص/ }))
    await user.click(within(sheet).getByRole('button', { name: 'زيادة الكمية' }))
    await user.click(within(sheet).getByRole('button', { name: 'أضف للسلة · 680 ج.م' }))

    await user.click(await screen.findByRole('button', { name: /عرض السلة \(2\) · 680 ج.م/ }))
    const cart = await screen.findByRole('dialog', { name: 'السلة' })
    expect(within(cart).getByText('صدور فراخ')).toBeInTheDocument()
    expect(within(cart).getByText('نص · 340 ج.م')).toBeInTheDocument()
    await user.click(within(cart).getByRole('link', { name: 'إتمام الطلب' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'إتمام الطلب' })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'استلام من الفرع' }))
    await user.type(screen.getByLabelText('الاسم'), 'منى')
    await user.type(screen.getByLabelText('رقم الموبايل'), '01112345678')
    await user.click(screen.getByRole('button', { name: 'تأكيد الطلب · 680 ج.م' }))

    expect(await screen.findByRole('heading', { name: /^تم إرسال طلبك/ })).toBeInTheDocument()
    expect(screen.getAllByText('#01').length).toBeGreaterThan(0)
    const timeline = screen.getByRole('list', { name: 'حالة الطلب' })
    expect(within(timeline).getByText('طلب جديد').closest('li')).toHaveAttribute('aria-current', 'step')
    expect(within(timeline).getByText('جاهز للاستلام')).toBeInTheDocument()
    expect(localStorage.getItem('km.cart.v1.ashry')).toBe('[]')
  })

  it('carries a note on an item from the item window to the cart and into the placed order', async () => {
    const user = userEvent.setup()
    renderAt('/branch/ashry')
    await user.click(screen.getByRole('button', { name: 'أضف صدور فراخ' }))
    const sheet = await screen.findByRole('dialog', { name: 'صدور فراخ' })
    await user.click(within(sheet).getByRole('button', { name: /أضف ملاحظة على الصنف/ }))
    await user.type(within(sheet).getByLabelText(/ملاحظة على الصنف/), 'من غير شطة')
    expect(within(sheet).getByText('10 / 120')).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: /^أضف للسلة/ }))
    // the same item without a note is its own line
    await user.click(screen.getByRole('button', { name: 'أضف صدور فراخ' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'صدور فراخ' })).getByRole('button', { name: /^أضف للسلة/ }))

    await user.click(await screen.findByRole('button', { name: /عرض السلة \(2\)/ }))
    const cart = await screen.findByRole('dialog', { name: 'السلة' })
    expect(within(cart).getAllByText('صدور فراخ')).toHaveLength(2)
    expect(within(cart).getByText('من غير شطة')).toBeInTheDocument()
    await user.click(within(cart).getByRole('link', { name: 'إتمام الطلب' }))

    await user.click(await screen.findByRole('radio', { name: 'استلام من الفرع' }))
    await user.type(screen.getByLabelText('الاسم'), 'منى')
    await user.type(screen.getByLabelText('رقم الموبايل'), '01112345678')
    await user.click(screen.getByRole('button', { name: /^تأكيد الطلب/ }))
    expect(await screen.findByRole('heading', { name: /^تم إرسال طلبك/ })).toBeInTheDocument()
    const [order] = await api.listOrders()
    expect(order.lines.map((l) => l.note)).toEqual(['من غير شطة', undefined])
  })

  it('validates delivery details and shows the zone fee and Tagamoa tax before ordering', async () => {
    const user = userEvent.setup()
    const item = getMenu('tagamoa').find((c) => c.name === 'المشويات')!.items.find((i) => i.name === 'صدور فراخ')!
    localStorage.setItem(
      'km.cart.v1.tagamoa',
      JSON.stringify([{ sizeId: item.sizes[0].id, itemId: item.id, name: item.name, sizeLabel: 'ربع', unitPrice: 1, qty: 2 }]),
    )
    renderAt('/branch/tagamoa/checkout')
    // the saved price (1) is replaced by the catalog price (250)
    await user.click(screen.getByRole('button', { name: 'تأكيد الطلب · 570 ج.م + التوصيل' }))
    expect(screen.getByText('اكتب الاسم.')).toBeInTheDocument()
    expect(screen.getByText('اختر المنطقة.')).toBeInTheDocument()
    expect(screen.getByLabelText('الاسم')).toHaveFocus()
    expect(screen.getByLabelText('الاسم')).toHaveAttribute('aria-invalid', 'true')

    // the zone field filters while typing, also with a different spelling
    const zone = screen.getByRole('combobox', { name: 'المنطقة' })
    await user.type(zone, 'اللوتس الشماليه')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await user.click(screen.getByRole('option', { name: /اللوتس الشمالية/ }))
    expect(zone).toHaveValue('اللوتس الشمالية · 75 ج.م')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByText('ضريبة 14٪')).toBeInTheDocument()
    expect(screen.getByText('70 ج.م')).toBeInTheDocument() // 14% of 500
    expect(screen.getByRole('button', { name: 'تأكيد الطلب · 645 ج.م' })).toBeEnabled()
  })

  it('shows booking-only items with a call button instead of add', () => {
    renderAt('/branch/tagamoa')
    expect(screen.getByRole('link', { name: 'احجز كتف' })).toHaveAttribute('href', 'tel:01008888329')
    expect(screen.queryByRole('button', { name: 'أضف كتف' })).not.toBeInTheDocument()
  })

  it('offers WhatsApp and the branch named by the order letter when an order is not found', async () => {
    renderAt('/order/Z-0042')
    expect(await screen.findByRole('heading', { name: 'لم نجد هذا الطلب' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'اتصل بالفرع' })).toHaveAttribute('href', 'tel:0552311777')
    expect(screen.getByRole('link', { name: 'واتساب' })).toHaveAttribute('href', 'https://wa.me/201061005627')
  })

  it('shows a not-found page for an unknown branch', () => {
    renderAt('/branch/cairo')
    expect(screen.getByRole('heading', { name: 'الصفحة غير موجودة' })).toBeInTheDocument()
  })
})

describe('call-center board', () => {
  it('lists new orders, moves them forward and cancels with a reason', async () => {
    const user = userEvent.setup()
    const item = getMenu('zagazig').find((c) => c.name === 'المشويات')!.items[0]
    await api.placeOrder({
      branchId: 'zagazig',
      orderType: 'pickup',
      customerName: 'كريم',
      phone: '01012345678',
      lines: [{ sizeId: item.sizes[0].id, qty: 1 }],
    })
    renderAt('/admin')

    const list = await screen.findByRole('list', { name: 'قائمة الطلبات' })
    expect(within(list).getByRole('heading', { name: '#01' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'جديد (1)' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(list).getByRole('button', { name: 'قبول الطلب' }))
    expect(await screen.findByRole('button', { name: 'جاري التجهيز (1)' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'جاري التجهيز (1)' }))
    await user.click(screen.getByRole('button', { name: 'إلغاء' }))

    const dialog = await screen.findByRole('dialog', { name: 'إلغاء الطلب #01' })
    const confirm = within(dialog).getByRole('button', { name: 'تأكيد الإلغاء' })
    expect(confirm).toBeDisabled()
    await user.click(within(dialog).getByRole('radio', { name: 'العميل لا يرد' }))
    await user.click(confirm)

    expect(await screen.findByRole('button', { name: 'ملغي (1)' })).toBeInTheDocument()
    const [order] = await api.listOrders()
    expect(order.status).toBe('cancelled')
    expect(order.cancelReason).toBe('العميل لا يرد')
    expect(order.history.map((h) => h.to)).toEqual(['new', 'preparing', 'cancelled'])
  })
})

describe('delivery zones screen', () => {
  it('adds a zone to a branch, offers it at checkout with its fee, and removes it after confirmation', async () => {
    const user = userEvent.setup()
    const router = renderAt('/admin/zones')
    // the staff screens load on demand
    await user.click(await screen.findByRole('button', { name: 'فرع التجمع الخامس' }))
    expect(await screen.findByRole('heading', { name: 'مناطق فرع التجمع الخامس (71)' })).toBeInTheDocument()
    // Tagamoa has plain areas only, so there is no type field
    expect(screen.queryByLabelText('النوع')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'إضافة المنطقة' }))
    expect(screen.getByText('اكتب اسم المنطقة.')).toBeInTheDocument()
    expect(screen.getByLabelText('اسم المنطقة')).toHaveFocus()

    await user.type(screen.getByLabelText('اسم المنطقة'), 'اللوتس الشمالية')
    await user.type(screen.getByLabelText('رسوم التوصيل (ج.م)'), '80')
    await user.click(screen.getByRole('button', { name: 'إضافة المنطقة' }))
    expect(await screen.findByText('هذه المنطقة موجودة بالفعل في هذا الفرع.')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('اسم المنطقة'))
    await user.type(screen.getByLabelText('اسم المنطقة'), 'مدينتي')
    await user.clear(screen.getByLabelText('رسوم التوصيل (ج.م)'))
    await user.type(screen.getByLabelText('رسوم التوصيل (ج.م)'), '١٥٠')
    await user.click(screen.getByRole('button', { name: 'إضافة المنطقة' }))
    expect(await screen.findByRole('heading', { name: 'مناطق فرع التجمع الخامس (72)' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('أُضيفت «مدينتي» إلى فرع التجمع الخامس برسوم 150 ج.م.')
    const list = screen.getByRole('list', { name: 'قائمة المناطق' })
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('مدينتي')

    // the customer sees it at checkout and the fee joins the total
    const item = getMenu('tagamoa').find((c) => c.name === 'المشويات')!.items.find((i) => i.name === 'صدور فراخ')!
    localStorage.setItem(
      'km.cart.v1.tagamoa',
      JSON.stringify([{ sizeId: item.sizes[0].id, itemId: item.id, name: item.name, sizeLabel: 'ربع', unitPrice: 250, qty: 1 }]),
    )
    await router.navigate('/branch/tagamoa/checkout')
    await user.type(await screen.findByRole('combobox', { name: 'المنطقة' }), 'مدينتي')
    await user.click(await screen.findByRole('option', { name: /مدينتي/ }))
    expect(screen.getByRole('button', { name: 'تأكيد الطلب · 435 ج.م' })).toBeEnabled() // 250 + 35 tax + 150

    // other branches do not get it
    await router.navigate('/admin/zones')
    await user.click(await screen.findByRole('button', { name: 'فرع الزقازيق' }))
    expect(await screen.findByRole('heading', { name: 'مناطق فرع الزقازيق (73)' })).toBeInTheDocument()
    expect(screen.queryByText('مدينتي')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'فرع التجمع الخامس' }))
    await user.click(await screen.findByRole('button', { name: 'حذف مدينتي' }))
    await user.click(screen.getByRole('button', { name: 'تأكيد الحذف' }))
    expect(await screen.findByRole('heading', { name: 'مناطق فرع التجمع الخامس (71)' })).toBeInTheDocument()
    expect(await api.listZones('tagamoa')).toHaveLength(71)
  })

  it('prices a zone the branch file left pending, with the branch own zone types', async () => {
    const user = userEvent.setup()
    renderAt('/admin/zones')
    expect(await screen.findByRole('heading', { name: 'مناطق تحتاج سعراً (8)' })).toBeInTheDocument()
    expect(await screen.findByLabelText('النوع')).toHaveValue('منطقة')

    await user.click(screen.getByRole('button', { name: 'حدد السعر: مجاورة 39' }))
    expect(screen.getByLabelText('النوع')).toHaveValue('مجاورة')
    expect(screen.getByLabelText('رقم أو اسم المجاورة')).toHaveValue('39')
    expect(screen.getByLabelText('رسوم التوصيل (ج.م)')).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'إضافة المنطقة' }))
    expect(screen.getByText('اكتب رسوم التوصيل رقماً صحيحاً من 0 إلى 5000 جنيه.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('رسوم التوصيل (ج.م)'), '45')
    await user.click(screen.getByRole('button', { name: 'إضافة المنطقة' }))

    expect(await screen.findByRole('heading', { name: 'مناطق تحتاج سعراً (7)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'مناطق فرع العاشر من رمضان (137)' })).toBeInTheDocument()
    expect((await api.listZones('ashry')).at(-1)).toMatchObject({ label: 'مجاورة 39', fee: 45, custom: true })
  })
})

describe('menu search and zone picker', () => {
  it('filters the menu by name, ignoring spelling variants, and says when nothing matches', async () => {
    const user = userEvent.setup()
    renderAt('/branch/ashry')
    const search = screen.getByRole('searchbox', { name: 'ابحث عن صنف' })
    await user.type(search, 'كفته')
    expect(screen.getByRole('button', { name: 'أضف كفتة فراخ' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'أضف صدور فراخ' })).not.toBeInTheDocument()
    // sections and category chips without a match are hidden
    expect(screen.queryByRole('heading', { level: 2, name: 'المشروبات' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'أقسام المنيو' })).queryByRole('link', { name: 'المشروبات' })).not.toBeInTheDocument()

    await user.clear(search)
    await user.type(search, 'بيتزا')
    expect(screen.getByText('لا يوجد صنف بهذا الاسم.')).toBeInTheDocument()
    await user.clear(search)
    expect(screen.getByRole('heading', { level: 2, name: 'المشروبات' })).toBeInTheDocument()
  })

  it('chooses a delivery zone with the keyboard and clears the choice when the text changes', async () => {
    const user = userEvent.setup()
    const item = getMenu('tagamoa').find((c) => c.name === 'المشويات')!.items.find((i) => i.name === 'صدور فراخ')!
    localStorage.setItem(
      'km.cart.v1.tagamoa',
      JSON.stringify([{ sizeId: item.sizes[0].id, itemId: item.id, name: item.name, sizeLabel: 'ربع', unitPrice: 250, qty: 1 }]),
    )
    renderAt('/branch/tagamoa/checkout')
    const zone = screen.getByRole('combobox', { name: 'المنطقة' })
    await user.click(zone)
    expect(await screen.findAllByRole('option')).toHaveLength(71)

    await user.type(zone, 'اللوتس')
    const options = screen.getAllByRole('option')
    expect(options.length).toBeGreaterThan(1)
    expect(zone).toHaveAttribute('aria-activedescendant', options[0].id)
    await user.keyboard('{ArrowDown}')
    expect(zone).toHaveAttribute('aria-activedescendant', options[1].id)
    await user.keyboard('{ArrowUp}{Enter}')
    expect(zone).toHaveAttribute('aria-expanded', 'false')
    expect((zone as HTMLInputElement).value).toMatch(/^اللوتس.* · \d+ ج\.م$/)
    expect(screen.queryByText('يُحدد بعد اختيار المنطقة')).not.toBeInTheDocument()

    // editing the text drops the choice, so an unfinished search is never ordered to
    await user.type(zone, 'x')
    expect(screen.getByText('يُحدد بعد اختيار المنطقة')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('لا توجد منطقة بهذا الاسم.')
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: /^تأكيد الطلب/ }))
    expect(screen.getByText('اختر المنطقة.')).toBeInTheDocument()
  })
})

describe('checkout draft and order number', () => {
  it('keeps what the customer typed across a reload and clears it once the order is placed', async () => {
    const user = userEvent.setup()
    const item = getMenu('ashry').find((c) => c.name === 'المشويات')!.items[0]
    const cart = JSON.stringify([{ sizeId: item.sizes[0].id, itemId: item.id, name: item.name, sizeLabel: item.sizes[0].label, unitPrice: item.sizes[0].price, qty: 1 }])
    localStorage.setItem('km.cart.v1.ashry', cart)
    const first = renderAt('/branch/ashry/checkout')
    await user.click(screen.getByRole('radio', { name: 'استلام من الفرع' }))
    await user.type(screen.getByLabelText('الاسم'), 'منى')
    await user.type(screen.getByLabelText('رقم الموبايل'), '01112345678')
    first.dispose()
    cleanup()

    // "reload": a fresh render reads the draft back
    renderAt('/branch/ashry/checkout')
    expect(screen.getByLabelText('الاسم')).toHaveValue('منى')
    expect(screen.getByLabelText('رقم الموبايل')).toHaveValue('01112345678')
    expect(screen.getByRole('radio', { name: 'استلام من الفرع' })).toBeChecked()

    await user.click(screen.getByRole('button', { name: /^تأكيد الطلب/ }))
    expect(await screen.findByRole('heading', { name: /^تم إرسال طلبك/ })).toBeInTheDocument()
    expect(localStorage.getItem('km.checkoutDraft.v1.ashry')).toBeNull()
    // the order number stands on its own with copy and share
    expect(screen.getByRole('button', { name: 'نسخ رقم الطلب' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'مشاركة رقم الطلب على واتساب' })).toHaveAttribute('href', expect.stringContaining(encodeURIComponent('#01')))
  })

  it('shows the remembered order above the branches on the home page', () => {
    localStorage.setItem('km.lastOrder.v1', JSON.stringify({ number: 'Z-0007', phone: '01012345678' }))
    renderAt('/')
    const strip = screen.getByRole('link', { name: /^طلبك Z-0007/ })
    const firstBranch = screen.getByRole('heading', { level: 2, name: 'فرع العاشر من رمضان' })
    expect(strip.compareDocumentPosition(firstBranch) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('call-center queue', () => {
  it('puts the longest-waiting order first and colours its wait time', async () => {
    const user = userEvent.setup()
    const pickup = (branchId: 'ashry' | 'zagazig', phone: string) => {
      const item = getMenu(branchId)[0].items[0]
      return api.placeOrder({ branchId, orderType: 'pickup', customerName: 'عميل', phone, lines: [{ sizeId: item.sizes[0].id, qty: 1 }] })
    }
    vi.setSystemTime(new Date('2027-01-04T10:00:00Z'))
    await pickup('ashry', '01012345678') // #01, 30 minutes old at 10:30
    vi.setSystemTime(new Date('2027-01-04T10:25:00Z'))
    await pickup('ashry', '01112345678') // #02, 5 minutes old
    vi.setSystemTime(new Date('2027-01-04T10:30:00Z'))
    renderAt('/admin')

    const list = await screen.findByRole('list', { name: 'قائمة الطلبات' })
    expect(within(list).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['#01', '#02'])
    expect(within(list).getByText('منذ 30 دقيقة')).toHaveClass('bg-danger-soft')
    expect(within(list).getByText('منذ 5 دقيقة')).toHaveClass('bg-closed-soft')
    // the items are on the card itself
    expect(within(list).getAllByRole('list')).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'الكل (2)' }))
    expect(within(screen.getByRole('list', { name: 'قائمة الطلبات' })).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['#02', '#01'])
  })
})

describe('visitors who did not order', () => {
  it('records each step of a visit once and shows staff where visitors stopped', async () => {
    const { recordStep } = await import('@/lib/visits')
    // This browser: opened the site, Ashry's menu and added to the cart (twice: counted once).
    recordStep('home')
    recordStep('menu', 'ashry')
    recordStep('cart', 'ashry')
    recordStep('cart', 'ashry')
    // Two other visitors: one left from the home page, one ordered at Tagamoa.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date())
    await api.logVisit('other-1', 'home')
    for (const step of ['menu', 'cart', 'checkout', 'ordered'] as const) await api.logVisit('other-2', step, 'tagamoa')
    await vi.waitFor(async () => expect((await api.visitFunnel({ date: today })).visitors).toBe(3))

    renderAt('/admin/visits')
    const summary = await screen.findByRole('list', { name: 'ملخص الزوار' })
    expect(summary).toHaveTextContent('زوار3')
    expect(summary).toHaveTextContent('طلبوا1')
    expect(summary).toHaveTextContent('لم يطلبوا2')
    const stops = screen.getByRole('region', { name: 'أين توقف من لم يطلب؟' })
    expect(within(stops).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^الصفحة الرئيسية.*1 \(50%\)$/),
      expect.stringMatching(/^المنيو.*0 \(0%\)$/),
      expect.stringMatching(/^السلة.*1 \(50%\)$/),
      expect.stringMatching(/^إتمام الطلب.*0 \(0%\)$/),
    ])
  })
})

describe('when the restaurant cannot be reached', () => {
  it('says the zones could not be loaded, instead of «no zone with this name», and retries', async () => {
    const { ApiError } = await import('@/lib/api')
    const user = userEvent.setup()
    const item = getMenu('tagamoa').find((c) => c.name === 'المشويات')!.items.find((i) => i.name === 'صدور فراخ')!
    localStorage.setItem('km.cart.v1.tagamoa', JSON.stringify([{ sizeId: item.sizes[0].id, itemId: item.id, name: item.name, sizeLabel: 'ربع', unitPrice: 1, qty: 1 }]))
    const failing = vi.spyOn(api, 'listZones').mockRejectedValueOnce(new ApiError('NETWORK'))
    renderAt('/branch/tagamoa/checkout')
    await user.click(screen.getByRole('combobox', { name: 'المنطقة' }))
    expect(await screen.findByText('تعذّر تحميل مناطق التوصيل. تأكد من الإنترنت.')).toBeInTheDocument()
    expect(screen.queryByText('لا توجد منطقة بهذا الاسم.')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'حاول مرة أخرى' }))
    expect(await screen.findByRole('option', { name: /اللوتس الشمالية/ })).toBeInTheDocument()
    failing.mockRestore()
  })

  it('says a tracking search failed to connect, instead of «not found»', async () => {
    const { ApiError } = await import('@/lib/api')
    const user = userEvent.setup()
    const failing = vi.spyOn(api, 'trackOrder').mockRejectedValueOnce(new ApiError('NETWORK'))
    renderAt('/track')
    await user.type(screen.getByLabelText('رقم الطلب أو رقم الموبايل'), '01012345678')
    await user.click(screen.getByRole('button', { name: 'عرض حالة الطلب' }))
    expect(await screen.findByText('تعذّر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.')).toBeInTheDocument()
    expect(screen.queryByText(/لم نجد طلباً/)).not.toBeInTheDocument()
    failing.mockRestore()
  })
})
