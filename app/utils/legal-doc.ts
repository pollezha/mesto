import type { DocSection } from '~/components/DocumentPage.vue'

// Нормализация юридического документа из словаря (Н102). tm() на сервере отдаёт строки, на клиенте —
// скомпилированные сообщения (функции) для КАЖДОГО строкового поля, включая type, поэтому
// все строки (type, heading, text, items[i], start) прогоняются через rt(), а не сравниваются как есть.
type Raw = unknown
type RawBlock = { type: Raw; text?: Raw; items?: Raw[]; start?: Raw }
export type RawLegalSection = { heading?: Raw; blocks: RawBlock[] }

export function normalizeLegalSections(
  raw: RawLegalSection[],
  str: (v: Raw) => string,
): DocSection[] {
  return raw.map((s) => ({
    ...(s.heading ? { heading: str(s.heading) } : {}),
    blocks: s.blocks.map((b) => {
      const type = str(b.type)
      if (type === 'p') return { type: 'p' as const, text: str(b.text) }
      const items = (b.items ?? []).map(str)
      if (type === 'ol') {
        const start =
          b.start === undefined ? NaN : Number(typeof b.start === 'number' ? b.start : str(b.start))
        return { type: 'ol' as const, items, ...(Number.isFinite(start) ? { start } : {}) }
      }
      return { type: 'ul' as const, items }
    }),
  }))
}
