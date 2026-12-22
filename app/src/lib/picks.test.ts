import { describe, expect, it } from 'vitest'
import { getMenu, type BranchId } from './catalog'
import { getPicks, getSides, LIGHT, pickPhoto, sectionPhoto } from './picks'

const names = (id: BranchId) => getPicks(id).map((i) => i.name)

describe('dishes at the top of the menu', () => {
  it('shows the owner\'s choice in every branch, only dishes that branch sells', () => {
    const west = ['ضلوع خليها مشاوي', 'فتة موزة', 'حمام محشي مشوي', 'لحم سوبر مندي', 'صينية خليها مشاوي']
    expect(names('ashry')).toEqual(west)
    expect(names('zagazig')).toEqual(west)
    expect(names('tagamoa')).toEqual(['فتة موزة بقري', 'حمام مشوي محشي فريك', 'لحم سوبر مندي', 'صينية خليها مشاوي'])
  })
  it('every one has a real photo and can be ordered online', () => {
    for (const id of ['ashry', 'zagazig', 'tagamoa'] as const) for (const i of getPicks(id)) {
      expect(i.image && !i.advanceNoticeHours, i.name).toBeTruthy()
      expect(pickPhoto(i), `${i.name}: needs its light copy in src/assets/picks`).toMatch(/picks/)
    }
  })
  it('uses section names that exist, and suggests nothing already in the cart or booked ahead', () => {
    for (const id of ['ashry', 'tagamoa'] as const) {
      const sections = getMenu(id).map((c) => c.name)
      for (const n of LIGHT) expect(sections).toContain(n)
      const first = getSides(id, [])
      expect(first.length).toBeGreaterThanOrEqual(6)
      expect(first.every((i) => i.sizes.length === 1 && !i.advanceNoticeHours)).toBe(true)
      expect(getSides(id, [first[0].id]).map((i) => i.id)).not.toContain(first[0].id)
    }
  })
  it('gives every section a photo of one of its own dishes, except those that have none yet', () => {
    for (const id of ['ashry', 'zagazig', 'tagamoa'] as const) {
      const bare = getMenu(id).filter((c) => !sectionPhoto(c)).map((c) => c.name)
      expect(bare, id).toEqual(id === 'tagamoa' ? ['الساندوتشات', 'المشروبات'] : ['الشوايات'])
      for (const c of getMenu(id)) if (sectionPhoto(c)) expect(c.items.some((x) => x.thumb === sectionPhoto(c))).toBe(true)
    }
  })
  it('keeps the starters right after the side dishes (owner, 2026-12-22)', () => {
    for (const id of ['ashry', 'zagazig', 'tagamoa'] as const) {
      const names = getMenu(id).map((c) => c.name)
      expect(names.indexOf('المقبلات')).toBe(names.indexOf('الأطباق الجانبية') + 1)
    }
  })
})
