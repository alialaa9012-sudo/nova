import { Citrus, Coffee, Drumstick, GlassWater, Salad, Utensils } from 'lucide-react'
import { expect, it } from 'vitest'
import { itemIcon } from './itemIcon'

it('draws the right sign for a dish without a photo', () => {
  expect(itemIcon('بطاطس بوم فريت', 'الأطباق الجانبية')).toBe(Utensils)
  expect(itemIcon('معمر حمام', 'الطواجن')).toBe(Drumstick)
  expect(itemIcon('شاي زردة', 'المشروبات')).toBe(Coffee)
  expect(itemIcon('مياه فوارة', 'المشروبات')).toBe(GlassWater)
  expect(itemIcon('عصير ليمون', 'المشروبات')).toBe(Citrus)
  expect(itemIcon('خيار مخلل', 'السلطات')).toBe(Salad)
})
