import { expect, test } from '@playwright/test'

test('one press adds a single-size dish, the card counts it, and it survives a reload', async ({ page }) => {
  await page.goto('/branch/ashry')
  const card = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'شوربة لسان عصفور', exact: true }) })
  await card.getByRole('button', { name: 'أضف شوربة لسان عصفور' }).click()
  await card.getByRole('button', { name: 'زيادة شوربة لسان عصفور' }).click()
  await expect(page.getByRole('button', { name: /عرض السلة \(2\) · 90 ج.م/ })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: /عرض السلة \(2\) · 90 ج.م/ })).toBeVisible()
  await card.getByRole('button', { name: 'تقليل شوربة لسان عصفور' }).click()
  await card.getByRole('button', { name: 'تقليل شوربة لسان عصفور' }).click()
  await expect(page.getByRole('button', { name: /عرض السلة/ })).toHaveCount(0)
  await expect(card.getByRole('button', { name: 'أضف شوربة لسان عصفور' })).toBeVisible()
})

test('a dish with sizes still asks for the size, and the dish name opens its details', async ({ page }) => {
  await page.goto('/branch/ashry')
  await page.getByRole('button', { name: 'أضف كفتة بقري' }).click()
  await expect(page.getByRole('dialog', { name: 'كفتة بقري' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'شوربة لسان عصفور', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'شوربة لسان عصفور' })).toBeVisible()
})

test('the cart suggests sides that go in with one press', async ({ page }) => {
  await page.goto('/branch/zagazig')
  await page.getByRole('button', { name: 'أضف شوربة لسان عصفور' }).click()
  await page.getByRole('button', { name: /عرض السلة/ }).click()
  const cart = page.getByRole('dialog', { name: 'السلة' })
  await cart.getByRole('button', { name: /أضف طحينة/ }).click()
  await expect(cart.getByRole('button', { name: 'حذف طحينة' })).toBeVisible()
  await expect(cart.getByRole('button', { name: /أضف طحينة/ })).toHaveCount(0)
})

test('a dish whose record changed is not merged with one added now', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('km.cart.v1.ashry', JSON.stringify([{ sizeId: 'w1-1', itemId: 'w1', name: 'صنف قديم', sizeLabel: '', unitPrice: 10, qty: 3 }])))
  await page.goto('/branch/ashry')
  await page.getByRole('button', { name: 'أضف شوربة لسان عصفور' }).click()
  // Two rows in the cart: the one to review (never charged) and the new one.
  await expect(page.getByRole('button', { name: /عرض السلة \(2\) · 45 ج.م/ })).toBeVisible()
})

test('the keyboard keeps its place while adding and removing', async ({ page }) => {
  await page.goto('/branch/ashry')
  await page.getByRole('button', { name: 'أضف شوربة لسان عصفور' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'زيادة شوربة لسان عصفور' })).toBeFocused()
  await page.getByRole('button', { name: 'تقليل شوربة لسان عصفور' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'أضف شوربة لسان عصفور' })).toBeFocused()
})
