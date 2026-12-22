import type { MenuCategory } from '@/lib/catalog'
import { sectionPhoto } from '@/lib/picks'
import { ItemImage } from './ItemImage'
import { ModalSheet } from './ModalSheet'

/** Every section at once, with a photo and how many dishes it has. */
export function CategorySheet({ open, onOpenChange, categories, onSelect }: { open: boolean; onOpenChange: (open: boolean) => void; categories: MenuCategory[]; onSelect: (id: string) => void }) {
  return (
    <ModalSheet open={open} onOpenChange={onOpenChange} title="كل الأقسام" description="اختر القسم وننقلك له على طول.">
      <ul className="grid grid-cols-2 gap-2">
        {categories.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onSelect(c.id)} className="flex min-h-[60px] w-full items-center gap-2.5 rounded-2xl bg-control p-1.5 text-start outline-none hover:bg-gold-soft focus-visible:ring-3 focus-visible:ring-ring/50">
              <ItemImage src={sectionPhoto(c)} name="" category={c.name} className="size-12 shrink-0 rounded-xl" iconClassName="size-6" />
              <span className="min-w-0 flex-1 font-naskh text-[17px] leading-6 font-bold max-[359px]:text-[16px]">{c.name}</span>
              <span className="pe-1.5 text-xs font-bold text-muted-foreground tabular-nums max-[359px]:hidden">{c.items.length}</span>
            </button>
          </li>
        ))}
      </ul>
    </ModalSheet>
  )
}
