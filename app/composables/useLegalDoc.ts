import type { RawLegalSection } from '~/utils/legal-doc'

// Юридический документ из словаря (Н102): locales/*.json → legal.<key> = { edition, sections[] }.
export function useLegalDoc(key: 'privacy' | 'consent' | 'newsletter') {
  const { tm, rt } = useI18n()
  const str = (v: unknown) => rt(v as Parameters<typeof rt>[0])
  return {
    edition: str(tm(`legal.${key}.edition`)),
    sections: normalizeLegalSections(
      tm(`legal.${key}.sections`) as unknown as RawLegalSection[],
      str,
    ),
  }
}
