import { Beef, CakeSlice, ChefHat, Citrus, Coffee, CookingPot, CupSoda, Drumstick, GlassWater, HandPlatter, Salad, Sandwich, Soup, Utensils, UtensilsCrossed, Wheat, type LucideIcon } from 'lucide-react'

/** By name first. «بط» is duck, but «بطاطس» is not. */
const BY_NAME: [RegExp, LucideIcon][] = [
  [/بطاطس/, Utensils],
  [/فراخ|فرخة|دجاج|حمام|بط|ديك|طاووق/, Drumstick],
  [/^(شاي|قهوة)/, Coffee],
  [/^مياه/, GlassWater],
  [/^عصير/, Citrus],
]

const BY_CATEGORY: [RegExp, LucideIcon][] = [
  [/مشروب/, CupSoda],
  [/حلو/, CakeSlice],
  [/سلط/, Salad],
  [/شورب|فت/, Soup],
  [/مقبلات|ساندو/, Sandwich],
  [/شواي|صوان|عزائم/, HandPlatter],
  [/طواجن|طاس|روستو|بدوي/, CookingPot],
  [/مندي/, ChefHat],
  [/جانبي/, Wheat],
  [/رئيسي/, UtensilsCrossed],
  [/مشوي|مشاوي/, Beef],
]

/** The drawn sign of an item until its photo arrives: from its name when that says it, otherwise from its category. */
export function itemIcon(name: string, category: string): LucideIcon {
  return (BY_NAME.find(([re]) => re.test(name)) ?? BY_CATEGORY.find(([re]) => re.test(category)))?.[1] ?? Utensils
}

