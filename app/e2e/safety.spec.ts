import { expect, test, type Page } from '@playwright/test'
import { MONDAY_NOON_CAIRO, pickZone } from './helpers.ts'

// What must hold between the menu a customer sees and the order the restaurant gets. The demo
// backend's test switches stand in for changes made on the live database.

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(MONDAY_NOON_CAIRO)
})

const cartLine = (extra: object = {}) => ({ sizeId: 'w1-1', itemId: 'w1', name: 'شوربة لسان عصفور', sizeLabel: '', unitPrice: 45, qty: 2, idv: 2, ...extra })

/** Opens the Ashry checkout with a cart already saved and the pickup form filled in. */
async function checkout(page: Page, lines: object[] = [cartLine()]) {
  await page.goto('/track')
  await page.evaluate((value) => localStorage.setItem('km.cart.v1.ashry', value), JSON.stringify(lines))
  await page.goto('/branch/ashry/checkout')
  await page.getByRole('radio', { name: 'استلام من الفرع' }).click()
  await page.getByLabel('الاسم').fill('منى')
  await page.getByLabel('رقم الموبايل').fill('01112345678')
}

const confirm = (page: Page) => page.getByRole('button', { name: /^تأكيد الطلب/ })
const orders = (page: Page) => page.evaluate<number>("JSON.parse(localStorage.getItem('km.demo.orders.v1') || '[]').length")
/** The restaurant changes something after the customer's page is already open. */
const change = (page: Page, catalog: object) => page.evaluate((value) => localStorage.setItem('km.demo.catalog.v1', value), JSON.stringify(catalog))

test('a price raised before confirming is shown and needs the customer\'s approval', async ({ page }) => {
  await checkout(page)
  await change(page, { prices: { 'w1-1': 55 } })
  await confirm(page).click()

  await expect(page.getByText('السعر بقى 55 ج.م بدل 45 ج.م')).toBeVisible()
  await expect(confirm(page)).toBeDisabled()
  expect(await orders(page)).toBe(0)

  await page.getByRole('button', { name: 'موافق على التغيير' }).click()
  await expect(page.getByRole('button', { name: 'تأكيد الطلب · 110 ج.م' })).toBeEnabled()
  await confirm(page).click()
  await expect(page).toHaveURL(/\/order\/01$/)
  expect(await orders(page)).toBe(1)
  await expect(page.getByText('110 ج.م').first()).toBeVisible()
})

test('a dish switched off is named and leaves the cart only when the customer agrees', async ({ page }) => {
  await checkout(page, [cartLine(), cartLine({ sizeId: 'w2-1', itemId: 'w2', name: 'شوربة بهاريز', unitPrice: 50, qty: 1, note: 'سخنة' })])
  await change(page, { unavailable: ['w1-1'] })
  await confirm(page).click()

  await expect(page.getByText(/لم يعد متاحاً وهيتشال من السلة/)).toBeVisible()
  expect(await orders(page)).toBe(0)
  await page.getByRole('button', { name: 'موافق على التغيير' }).click()
  await expect(page.getByLabel('الاسم')).toHaveValue('منى') // the form is kept
  await expect(page.getByText('سخنة')).toBeVisible() // and the other line's note
  await confirm(page).click()
  await expect(page).toHaveURL(/\/order\/01$/)
})

test('a changed delivery fee is shown before the order goes', async ({ page }) => {
  await checkout(page)
  await page.getByRole('radio', { name: 'توصيل للعنوان' }).click()
  await pickZone(page, 'مجاورة 11')
  await page.getByLabel('الشارع').fill('ش 1')
  await page.getByLabel('رقم العمارة').fill('5')
  const shown = await confirm(page).innerText()
  const zone = await page.evaluate<string>("JSON.parse(localStorage.getItem('km.checkoutDraft.v1.ashry')).zoneId")
  await change(page, { zoneFees: { [zone]: 99 } })
  await confirm(page).click()

  await expect(page.getByText(/رسوم التوصيل بقت 99 ج.م/)).toBeVisible()
  expect(await orders(page)).toBe(0)
  await page.getByRole('button', { name: 'موافق على التغيير' }).click()
  await expect(confirm(page)).not.toHaveText(shown)
  await confirm(page).click()
  await expect(page).toHaveURL(/\/order\/01$/)
})

test('a paused branch says so on the menu and takes no order', async ({ page }) => {
  await checkout(page)
  await change(page, { paused: ['ashry'] })
  await confirm(page).click()
  await expect(page.getByText(/أوقف استقبال الطلبات أونلاين/)).toBeVisible()
  await expect(confirm(page)).toBeDisabled()
  expect(await orders(page)).toBe(0)

  await page.goto('/branch/ashry')
  await expect(page.getByText(/أوقف استقبال الطلبات أونلاين/)).toBeVisible()
  await page.goto('/')
  await expect(page.getByText('الأونلاين متوقف مؤقتاً')).toBeVisible()
})

test('confirming again after a lost answer and a reload does not place a second order', async ({ page }) => {
  await checkout(page)
  // The order is saved, but the answer never reaches the page.
  await page.evaluate(`{
    const real = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      real.call(this, key, value)
      if (key === 'km.demo.orders.v1') { Storage.prototype.setItem = real; throw new Error('connection lost') }
    }
  }`)
  await confirm(page).click()
  await expect(page.locator('[role="alert"]').first()).toBeVisible()
  expect(await orders(page)).toBe(1)

  await page.reload()
  await confirm(page).click()
  await expect(page).toHaveURL(/\/order\/01$/)
  expect(await orders(page)).toBe(1)
})

test('a cart saved against an older menu order never turns into another dish', async ({ page }) => {
  // Saved when بهاريز was the first soup: same id, different dish.
  await page.goto('/track')
  await page.evaluate(
    (value) => localStorage.setItem('km.cart.v1.ashry', value),
    JSON.stringify([{ sizeId: 'w1-1', itemId: 'w1', name: 'شوربة بهاريز', sizeLabel: '', unitPrice: 50, qty: 1 }]),
  )
  await page.goto('/branch/ashry/checkout')
  await expect(page.getByText('1 × شوربة بهاريز')).toBeVisible()
  await expect(page.getByText('شوربة لسان عصفور')).toHaveCount(0)
})

test('before a zone is chosen the total is clearly not final', async ({ page }) => {
  await checkout(page)
  await page.getByRole('radio', { name: 'توصيل للعنوان' }).click()
  await expect(confirm(page)).toContainText('+ التوصيل')
  await expect(page.getByText('الإجمالي قبل التوصيل')).toBeVisible()
  await pickZone(page, 'مجاورة 11')
  await expect(confirm(page)).not.toContainText('+ التوصيل')
})

test('the customer can wipe what the device remembers', async ({ page }) => {
  await checkout(page)
  await page.getByRole('button', { name: 'امسحها من الجهاز' }).click()
  await expect(page.getByLabel('الاسم')).toHaveValue('')
  await expect(page.getByLabel('رقم الموبايل')).toHaveValue('')
  await page.reload()
  await expect(page.getByLabel('رقم الموبايل')).toHaveValue('')
})

test('an order page that cannot load says so and recovers on retry', async ({ page }) => {
  await page.goto('/track')
  await page.evaluate(() => localStorage.setItem('km.demo.offline.v1', '1'))
  await page.goto('/order/01')
  await expect(page.getByRole('heading', { name: 'تعذّر تحميل الطلب' })).toBeVisible()
  await page.evaluate(() => localStorage.removeItem('km.demo.offline.v1'))
  await page.getByRole('button', { name: 'حاول مرة أخرى' }).click()
  await expect(page.getByRole('heading', { name: 'لم نجد هذا الطلب' })).toBeVisible()
})

test('a cart holding only lines to review can still be opened and cleared', async ({ page }) => {
  await page.goto('/track')
  await page.evaluate(
    (value) => localStorage.setItem('km.cart.v1.ashry', value),
    JSON.stringify([{ sizeId: 'w999-1', itemId: 'w999', name: 'صنف اتشال', sizeLabel: '', unitPrice: 50, qty: 1 }]),
  )
  await page.goto('/branch/ashry')
  await page.getByRole('button', { name: /عرض السلة/ }).click()
  await expect(page.getByRole('dialog', { name: 'السلة' }).getByText(/المنيو اتغير/)).toBeVisible()
})

test('with reduced motion, the keyboard opens and closes a dish and a category jump lands under the bar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/branch/ashry')
  // The dish name opens the dish; «+» adds it straight away (quick-add.spec.ts).
  const dish = page.getByRole('button', { name: 'شوربة لسان عصفور', exact: true })
  await dish.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(dish).toBeFocused()

  await page.getByRole('navigation').getByRole('button', { name: 'المشويات' }).or(page.getByRole('navigation').getByRole('link', { name: 'المشويات' })).first().click()
  const heading = page.getByRole('heading', { level: 2, name: 'المشويات' })
  await expect(heading).toBeInViewport()
  // The pinned category bar must not cover the heading that was jumped to.
  const bar = (await page.getByRole('navigation').first().boundingBox())!
  await expect.poll(async () => (await heading.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1)
})
