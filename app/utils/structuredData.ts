// Микроразметка schema.org (JSON-LD) — Н107, решение владельца 02.12.2026 («метаданные для поисковой выдачи»).
// Чистые функции без Nuxt: данные приходят аргументами (адреса — из config/links.ts, тексты — из словарей).
// Только то, что есть на сайте: адреса, города, телефоны не выдумываются; пустые поля не выводятся.

export interface OrganizationInput {
  /** Домен без завершающего слэша. */
  origin: string
  /** Название в текущей локали (logo.label). */
  name: string
  /** Другие написания названия; совпадающие с name отбрасываются. */
  alternateNames: string[]
  /** Адрес главной текущей локали, абсолютный. */
  url: string
  /** Почта без `mailto:`. */
  email: string
  /** Профили в соцсетях (без почты и WhatsApp). */
  sameAs: string[]
  /** Заголовки блоков и пунктов услуг. */
  knowsAbout: string[]
  /** Код языка: ru | en. */
  lang: string
}

export interface CaseInput {
  origin: string
  name: string
  description: string
  url: string
  lang: string
}

const unique = (items: string[]) => [...new Set(items.map((s) => s.trim()).filter(Boolean))]

/** Убирает пустые строки и массивы — «отсутствие пустых полей». */
function compact<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => {
      if (v === undefined || v === null) return false
      if (typeof v === 'string') return v.trim() !== ''
      if (Array.isArray(v)) return v.length > 0
      return true
    }),
  ) as T
}

export const organizationId = (origin: string) => `${origin}/#organization`
export const websiteId = (origin: string) => `${origin}/#website`

export function buildHomeStructuredData(input: OrganizationInput) {
  const { origin, name, lang } = input
  return {
    '@context': 'https://schema.org',
    '@graph': [
      compact({
        '@type': 'Organization',
        '@id': organizationId(origin),
        name,
        alternateName: unique(input.alternateNames).filter((n) => n !== name),
        url: input.url,
        email: input.email.replace(/^mailto:/i, ''),
        logo: `${origin}/icon-512.png`,
        sameAs: unique(input.sameAs),
        knowsAbout: unique(input.knowsAbout),
      }),
      {
        '@type': 'WebSite',
        '@id': websiteId(origin),
        name,
        url: input.url,
        inLanguage: lang,
        publisher: { '@id': organizationId(origin) },
      },
    ],
  }
}

export function buildCaseStructuredData(input: CaseInput) {
  return compact({
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    name: input.name,
    description: input.description,
    url: input.url,
    inLanguage: input.lang,
    creator: { '@id': organizationId(input.origin) },
  })
}

/** JSON для <script type="application/ld+json">: `<` экранируется, чтобы текст не закрыл тег. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
