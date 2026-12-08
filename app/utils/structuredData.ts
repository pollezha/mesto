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
  /** Адрес главной той же локали (от него строится @id организации). */
  homeUrl: string
  /** Название организации в текущей локали. */
  orgName: string
  name: string
  description: string
  url: string
  lang: string
}

export interface BreadcrumbItem {
  name: string
  /** Абсолютный адрес пункта. */
  url: string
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

// @id — от адреса главной текущей локали: RU и EN описывают разные узлы со своими name, url, inLanguage.
const idBase = (homeUrl: string) =>
  homeUrl.indexOf('/', homeUrl.indexOf('//') + 2) === -1 ? `${homeUrl}/` : homeUrl
export const organizationId = (homeUrl: string) => `${idBase(homeUrl)}#organization`
export const websiteId = (homeUrl: string) => `${idBase(homeUrl)}#website`

export function buildHomeStructuredData(input: OrganizationInput) {
  const { origin, name, lang } = input
  return {
    '@context': 'https://schema.org',
    '@graph': [
      compact({
        '@type': 'Organization',
        '@id': organizationId(input.url),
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
        '@id': websiteId(input.url),
        name,
        url: input.url,
        inLanguage: lang,
        publisher: { '@id': organizationId(input.url) },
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
    creator: {
      '@type': 'Organization',
      '@id': organizationId(input.homeUrl),
      name: input.orgName,
      url: input.homeUrl,
    },
  })
}

/** BreadcrumbList: пункты по порядку, position с 1; последний — текущая страница. */
export function buildBreadcrumbStructuredData(items: BreadcrumbItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  }
}

/** JSON для <script type="application/ld+json">: `<` экранируется, чтобы текст не закрыл тег. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
