import { getMenu, type BranchId, type MenuCategory, type MenuItem } from '@/lib/catalog'
import { imageKey } from '@/lib/text'

/**
 * The dishes at the top of the menu, chosen by the owner on 2026-12-22 (one from each kind), for now.
 * التجمع does not sell «ضلوع خليها مشاوي», so it shows four. The tray is last because it is the dearest.
 */
const WEST = ['ضلوع خليها مشاوي', 'فتة موزة', 'حمام محشي مشوي', 'لحم سوبر مندي', 'صينية خليها مشاوي']
const PICKS: Record<string, string[]> = {
  ashry: WEST,
  zagazig: WEST,
  tagamoa: ['فتة موزة بقري', 'حمام مشوي محشي فريك', 'لحم سوبر مندي', 'صينية خليها مشاوي'],
}
/** Sections people add on the side: small cards, three in a row. */
export const LIGHT = ['الأطباق الجانبية', 'المقبلات', 'السلطات', 'المشروبات']

export function getPicks(branchId: BranchId): MenuItem[] {
  const all = getMenu(branchId).flatMap((c) => c.items)
  return PICKS[branchId].flatMap((n) => all.find((i) => i.name === n && !i.advanceNoticeHours) ?? [])
}
/** 600×400 copies of their photos (src/assets/picks, named after the dish): a fifth of the full size, so the menu opens fast. */
const photos = new Map(
  Object.entries(import.meta.glob<string>('../assets/picks/*.webp', { eager: true, query: '?url', import: 'default' })).map(([path, url]) => [
    imageKey(path.slice(path.lastIndexOf('/') + 1, -'.webp'.length)),
    url,
  ]),
)
export const pickPhoto = (item: MenuItem): string | undefined => photos.get(imageKey(item.name)) ?? item.image

/** Two from each side section, photo first, leaving out what is already in the cart. */
export function getSides(branchId: string, inCart: string[]): MenuItem[] {
  const groups = ['السلطات', 'المقبلات', 'الأطباق الجانبية', 'المشروبات'].map((n) =>
    (getMenu(branchId).find((c) => c.name === n)?.items ?? []).filter((i) => i.sizes.length === 1 && !i.advanceNoticeHours && !inCart.includes(i.id)).sort((a, b) => Number(Boolean(b.thumb)) - Number(Boolean(a.thumb))).slice(0, 2),
  )
  return [0, 1].flatMap((n) => groups.flatMap((g) => g[n] ?? []))
}

/** The dish whose photo stands for its section in the category bar, where the first one is not the best. */
const FACES = ['أرز بالخلطة بالمكسرات', 'أرز خلطة بالمكسرات', 'ورق عنب', 'سلطة خضراء', 'مياه صغيرة']

/** A section with no photos yet gets none, and the bar draws its sign instead. */
export function sectionPhoto({ items }: Pick<MenuCategory, 'items'>): string | undefined {
  return (items.find((i) => i.thumb && FACES.includes(i.name)) ?? items.find((i) => i.thumb))?.thumb
}
