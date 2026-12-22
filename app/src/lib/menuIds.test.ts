import { describe, expect, it } from 'vitest'
import { branches, getMenu, menuFromCsv } from './catalog'
import lock from '../../data/menu_ids.lock.csv?raw'
import { parseCsv } from '@/data/csv'

const header = 'category,item,size_label,price,description,advance_notice_hours,status,note,source,id'
const soup = (name: string, id: string, price = 45) => `الشوربة,${name},,${price},,,ok,,p2,${id}`
const idsByName = (text: string) => Object.fromEntries(menuFromCsv('t.csv', 'w', text).flatMap((c) => c.items.map((i) => [i.name, i.sizes.map((s) => s.id)])))

describe('permanent menu ids', () => {
  it('stay with their dish when rows are inserted or reordered', () => {
    const before = [header, soup('لسان عصفور', 'w1-1'), soup('بهاريز', 'w2-1', 50)].join('\n')
    const after = [header, soup('كريمة', 'w9-1'), soup('بهاريز', 'w2-1', 50), soup('لسان عصفور', 'w1-1')].join('\n')
    expect(idsByName(after)).toMatchObject(idsByName(before))
  })

  it('refuse a row without its own id', () => {
    expect(() => idsByName([header, soup('عدس', '')].join('\n'))).toThrow(/needs its own id/)
    expect(() => idsByName([header, soup('عدس', 'w1-1'), soup('بهاريز', 'w1-1')].join('\n'))).toThrow(/needs its own id/)
  })

  it('are never handed to another dish (data/menu_ids.lock.csv)', () => {
    // Renamed a dish? Update its line in the lock file. Added a different dish? Give it a new id.
    const locked = new Map(parseCsv(lock).map((r) => [r.id, `${r.menu_file}|${r.category}|${r.item}|${r.size_label}`]))
    for (const branch of branches) {
      for (const category of getMenu(branch.id)) {
        for (const item of category.items) {
          for (const size of item.sizes) expect(locked.get(size.id), size.id).toBe(`${branch.menuFile}|${category.name}|${item.name}|${size.label}`)
        }
      }
    }
  })
})
