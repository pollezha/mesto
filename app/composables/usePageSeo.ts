import { links as siteLinks } from '~~/config/links'
import { SITE_URL } from '~~/config/site'
import {
  buildCaseStructuredData,
  buildHomeStructuredData,
  serializeJsonLd,
} from '~/utils/structuredData'

// Общая SEO-основа страниц — ТЗ → «SEO», «Контент» (Р21, Р28, Р60, В3).
// title; description — только где положено (главная, «Услуги», «Контакты», кейс); canonical — абсолютный,
// без завершающего слэша; hreflang (ru, en, x-default → RU) — только у страниц с парой RU/EN;
// noindex — у 404; Open Graph — заголовок, описание, тип, адрес, название сайта, локали; twitter:card — summary.
// Н105 — решение владельца 02.12.2026: title с ключевыми словами (locales → meta.*.title), поверх формата Р28.
// Н107 — решение владельца 02.12.2026: Open Graph-дополнения и JSON-LD (главная — Organization + WebSite, кейс — CreativeWork).
// <html lang> ставится глобально в app.vue.

export interface PageSeoOptions {
  /** Готовый title страницы («Раздел — МЕСТО»). */
  title: string
  /** Meta description; у документов и 404 не передаётся. */
  description?: string
  /** У страницы есть пара RU/EN: выводятся hreflang и x-default. */
  alternates?: boolean
  /** noindex — 404. */
  noindex?: boolean
  /** JSON-LD: на главной — Organization и WebSite, в кейсе — CreativeWork; на остальных страницах не выводится. */
  schema?: 'home' | 'case'
}

// Н107: ключи блоков и пунктов услуг словаря services.blocks.* (структура, не тексты) — для knowsAbout.
const SERVICE_BLOCKS = {
  branding: ['fullBranding', 'rebranding', 'logo', 'brandbook'],
  marketing: ['communicationStrategy', 'social', 'adCreatives'],
  interfaces: ['platforms', 'websites', 'mobileApps'],
  support: ['consultation', 'support'],
} as const

const OG_LOCALES = { ru: 'ru_RU', en: 'en_US' } as const

export function usePageSeo(options: PageSeoOptions) {
  const { locale, t } = useI18n()
  const localePath = useLocalePath()
  const switchLocalePath = useSwitchLocalePath()
  const route = useRoute()
  // Домен — NUXT_PUBLIC_SITE_URL, по умолчанию из docs (config/site.ts).
  const origin = (useRuntimeConfig().public.siteUrl || SITE_URL).replace(/\/+$/, '')

  const absolute = (path: string) => {
    const clean = path.replace(/[?#].*$/, '').replace(/\/+$/, '')
    return `${origin}${clean}`
  }

  const canonical = computed(() => absolute(switchLocalePath(locale.value) || route.path))

  const links = computed(() => {
    const list: { rel: string; href: string; hreflang?: string }[] = [
      { rel: 'canonical', href: canonical.value },
    ]
    const ruPath = switchLocalePath('ru')
    const enPath = switchLocalePath('en')
    // Пара должна существовать в обеих локалях, иначе hreflang не ставится.
    if (options.alternates && ruPath && enPath) {
      const ru = absolute(ruPath)
      list.push(
        { rel: 'alternate', hreflang: 'ru', href: ru },
        { rel: 'alternate', hreflang: 'en', href: absolute(enPath) },
        { rel: 'alternate', hreflang: 'x-default', href: ru },
      )
    }
    return list
  })

  useHead({ link: links })

  const hasPair = !!(options.alternates && switchLocalePath('ru') && switchLocalePath('en'))
  const current = locale.value === 'en' ? 'en' : 'ru'
  const other = current === 'en' ? 'ru' : 'en'

  // Н106 — фавикон сделан (public/, ссылки в app.vue); TODO(question): В3 — og:image не задаётся до ответа владельца
  useSeoMeta({
    title: options.title,
    ogTitle: options.title,
    description: options.description,
    ogDescription: options.description,
    ogType: 'website',
    ogUrl: canonical,
    ogSiteName: t('logo.label'),
    ogLocale: OG_LOCALES[current],
    // Альтернативная локаль — только у страниц с парой RU/EN.
    ogLocaleAlternate: hasPair ? [OG_LOCALES[other]] : undefined,
    twitterCard: 'summary',
    robots: options.noindex ? 'noindex' : undefined,
  })

  if (options.schema) {
    const lang = current
    let data: object
    if (options.schema === 'home') {
      const serviceTitles = Object.entries(SERVICE_BLOCKS).flatMap(([block, items]) => [
        t(`services.blocks.${block}.title`),
        ...items.map((item) => t(`services.blocks.${block}.items.${item}.title`)),
      ])
      data = buildHomeStructuredData({
        origin,
        name: t('logo.label'),
        alternateNames: ['МЕСТО', 'MESTO'],
        url: absolute(localePath('/')),
        email: siteLinks.email.href,
        // Профили площадок; WhatsApp (wa.me) — не профиль, почта — не адрес сайта.
        sameAs: Object.entries(siteLinks)
          .filter(([key]) => key !== 'email' && key !== 'whatsapp')
          .map(([, link]) => link.href),
        knowsAbout: serviceTitles,
        lang,
      })
    } else {
      data = buildCaseStructuredData({
        origin,
        name: t('case.h1'),
        description: options.description ?? '',
        url: canonical.value,
        lang,
      })
    }
    useHead({ script: [{ type: 'application/ld+json', innerHTML: serializeJsonLd(data) }] })
  }
}
