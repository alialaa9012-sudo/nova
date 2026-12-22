import { expect, test, type Page } from '@playwright/test'

// The staff board on the local demo, with synthetic orders written straight into its store.
// Cairo is UTC+2 in December.
const BEFORE_MIDNIGHT = new Date('2026-12-21T21:59:50Z') // 21 Dec 23:59:50 in Cairo
const AFTER_MIDNIGHT = '2026-12-21T22:00:30Z' //            22 Dec 00:00:30 in Cairo

const order = (id: string, number: string, date: string, createdAt: string, status = 'new', name = 'عميل تجربة') => ({
  id,
  number,
  date,
  branchId: 'ashry',
  orderType: 'pickup',
  status,
  customerName: name,
  phone: '01000000000',
  lines: [{ name: 'صدور فراخ', sizeLabel: 'نص', unitPrice: 340, qty: 1, lineTotal: 340 }],
  totals: { subtotal: 340, deliveryFee: 0, service: 0, tax: 0, total: 340 },
  createdAt,
  updatedAt: createdAt,
  history: [{ from: null, to: 'new', at: createdAt }],
})

/** Adds an order from a second tab, the way another screen or a customer would. */
async function addOrder(page: Page, o: ReturnType<typeof order>) {
  const other = await page.context().newPage()
  await other.goto('/track')
  await other.evaluate((value) => {
    const all = JSON.parse(localStorage.getItem('km.demo.orders.v1') ?? '[]') as unknown[]
    localStorage.setItem('km.demo.orders.v1', JSON.stringify([...all, value]))
  }, o)
  await other.close()
}

const list = (page: Page) => page.getByRole('list', { name: 'قائمة الطلبات' })

test('the board moves to the new day at midnight and still shows yesterday\'s unfinished order', async ({ page }) => {
  await page.clock.install({ time: BEFORE_MIDNIGHT })
  await page.goto('/admin')
  await addOrder(page, order('a', '07', '2026-12-21', '2026-12-21T21:59:00Z', 'new', 'طلب قبل منتصف الليل'))
  await expect(list(page)).toContainText('طلب قبل منتصف الليل')
  await expect(page.getByLabel('التاريخ')).toHaveValue('2026-12-21')

  await page.clock.runFor(90_000)
  await expect(page.getByLabel('التاريخ')).toHaveValue('2026-12-22')

  await addOrder(page, order('b', '01', '2026-12-22', AFTER_MIDNIGHT, 'new', 'طلب بعد منتصف الليل'))
  await page.clock.runFor(16_000)
  await expect(list(page)).toContainText('طلب بعد منتصف الليل')
  await expect(list(page)).toContainText('طلب قبل منتصف الليل')
  await expect(page.getByRole('button', { name: 'جديد (2)' })).toBeVisible()
})

test('a date the agent picked stays put past midnight, new orders still count, and one tap returns to today', async ({ page }) => {
  await page.clock.install({ time: BEFORE_MIDNIGHT })
  await page.goto('/admin')
  await page.getByLabel('التاريخ').fill('2026-12-18')
  await page.clock.runFor(90_000)
  await expect(page.getByLabel('التاريخ')).toHaveValue('2026-12-18')

  // Still looking at an old day: a new order must be announced anyway.
  await addOrder(page, order('b', '01', '2026-12-22', AFTER_MIDNIGHT))
  await page.clock.runFor(16_000)
  await expect(page).toHaveTitle(/^\(1\) طلب جديد/)

  await page.getByRole('button', { name: 'رجوع لليوم' }).click()
  await expect(page.getByLabel('التاريخ')).toHaveValue('2026-12-22')
  await expect(list(page)).toContainText('#01')
})

/** The demo backend's outage switch: every call fails like a dropped connection. */
const connection = (page: Page, up: boolean) =>
  page.evaluate((isUp) => {
    if (isUp) localStorage.removeItem('km.demo.offline.v1')
    else localStorage.setItem('km.demo.offline.v1', '1')
  }, up)

test('a board that cannot read says so, keeps the last list, and recovers without repeating itself', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-04T10:00:00Z') })
  await page.goto('/admin')
  await addOrder(page, order('c', '01', '2027-01-04', '2027-01-04T10:00:05Z'))
  await expect(list(page)).toContainText('#01')
  await expect(page.getByText(/آخر تحديث/).first()).toBeVisible()

  await connection(page, false)
  await page.clock.runFor(31_000) // two missed looks
  await expect(page.getByRole('alert')).toContainText('الاتصال متقطع')
  await expect(list(page)).toContainText('#01') // the last good list stays
  await expect(page).toHaveTitle(/^\(1\) طلب جديد/)

  await connection(page, true)
  await page.getByRole('button', { name: 'حاول التحديث الآن' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(list(page).getByRole('heading', { name: '#01' })).toHaveCount(1)
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'طلب جديد' })).toHaveCount(0)
})

test('a board that never managed to read does not claim there are no orders', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('km.demo.offline.v1', '1'))
  await page.goto('/admin')
  await expect(page.getByRole('alert')).toContainText('تعذّر تحميل الطلبات')
  await expect(page.getByText('لا توجد طلبات بهذه التصفية.')).toHaveCount(0)
})

test('the bell keeps ringing until the last waiting order is accepted or cancelled, on this screen or another', async ({ page, context }) => {
  // Counts the bell's output buses that are still connected (a bus is what the chimes play into).
  // A string, because these browser tests are type-checked without the DOM types.
  await page.addInitScript({
    content: `
      const live = new Set()
      const connect = AudioNode.prototype.connect
      const disconnect = AudioNode.prototype.disconnect
      AudioNode.prototype.connect = function (target, ...rest) {
        if (this instanceof GainNode && target instanceof GainNode) live.add(target)
        return connect.call(this, target, ...rest)
      }
      AudioNode.prototype.disconnect = function () {
        live.delete(this)
        disconnect.call(this)
      }
      window.ringing = () => live.size > 0`,
  })
  const ringing = () => page.evaluate<boolean>('window.ringing()')
  await page.clock.setFixedTime(new Date('2027-01-04T10:00:00Z'))
  await page.goto('/admin')
  // Some headless browsers allow sound without a click, and then there is no button to press.
  const enable = page.getByRole('button', { name: 'تفعيل الصوت والتنبيهات' })
  await expect(enable.or(page.getByText('صوت التنبيه جاهز'))).toBeVisible()
  if (await enable.isVisible()) await enable.click()
  await expect(page.getByText('صوت التنبيه جاهز')).toBeVisible()
  expect(await ringing()).toBe(false)

  await addOrder(page, order('r1', '01', '2027-01-04', '2027-01-04T10:00:00Z'))
  await addOrder(page, order('r2', '02', '2027-01-04', '2027-01-04T10:00:00Z'))
  await expect(page).toHaveTitle(/^\(2\)/)
  await expect.poll(ringing).toBe(true)
  await list(page).getByText('عميل تجربة').first().click() // an ordinary click does not silence it
  expect(await ringing()).toBe(true)
  await list(page).getByRole('button', { name: 'قبول الطلب' }).first().click()
  await expect(page).toHaveTitle(/^\(1\)/)
  expect(await ringing()).toBe(true)

  // The other one is accepted on a second screen.
  const second = await context.newPage()
  await second.clock.setFixedTime(new Date('2027-01-04T10:00:00Z'))
  await second.goto('/admin')
  await second.getByRole('button', { name: 'قبول الطلب' }).click()
  await expect(page).toHaveTitle(/^لوحة الكول سنتر/)
  await expect.poll(ringing).toBe(false)
})
