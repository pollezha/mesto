import type { DocSection } from '~/components/DocumentPage.vue'

// Юридический документ из словаря (Н102): locales/*.json → legal.<key> = { edition, sections[] }.
// tm() отдаёт скомпилированные сообщения, rt() превращает их в строки (с учётом экранирования vue-i18n).
type RawBlock = { type: 'p' | 'ul' | 'ol'; text?: unknown; items?: unknown[]; start?: unknown }
type RawSection = { heading?: unknown; blocks: RawBlock[] }

export function useLegalDoc(key: 'privacy' | 'consent' | 'newsletter') {
  const { t, tm, rt } = useI18n()
  const raw = tm(`legal.${key}.sections`) as unknown as RawSection[]
  const str = (v: unknown) => rt(v as Parameters<typeof rt>[0])
  const sections: DocSection[] = raw.map((s) => ({
    ...(s.heading ? { heading: str(s.heading) } : {}),
    blocks: s.blocks.map((b) =>
      b.type === 'p'
        ? { type: 'p' as const, text: str(b.text) }
        : {
            type: b.type,
            items: (b.items ?? []).map(str),
            ...(b.type === 'ol' && b.start ? { start: Number(b.start) } : {}),
          },
    ),
  }))
  return { edition: t(`legal.${key}.edition`), sections }
}
