import { links as siteLinks } from '~~/config/links'
import { serviceBlocks } from '~~/config/services'
import { SITE_URL, brandNames } from '~~/config/site'
import {
  buildBreadcrumbStructuredData,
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
// Н112 — решение владельца 08.12.2026 («делай», Яндекс Вебмастер): BreadcrumbList на внутренних страницах без видимых крошек в макете.
// <html lang> ставится глобально в app.vue.

export interface PageSeoOptions {
  /** Готовый title страницы (из locales → meta.*.title, с ключевыми словами — Н105). */
  title: string
  /** Meta description; у документов и 404 не передаётся. */
  description?: string
  /** У страницы есть пара RU/EN: выводятся hreflang и x-default. */
  alternates?: boolean
  /** noindex — 404. */
  noindex?: boolean
  /** JSON-LD: на главной — Organization и WebSite, в кейсе — CreativeWork; на остальных страницах не выводится. */
  schema?: 'home' | 'case'
  /**
   * Цепочка BreadcrumbList (Н112): Главная → [Проекты →] текущая страница. Только JSON-LD, на экране крошек нет.
   * name — название текущей страницы в локали; projects — вставить пункт «Проекты» (якорь #projects на главной, у кейса).
   */
  breadcrumbs?: { name: string; projects?: boolean }
}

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

  const scripts: { type: string; innerHTML: string }[] = []

  if (options.breadcrumbs) {
    // TODO(question): new Н112 — «Главная» подписана logo.label (отдельного ключа нет), «Проекты» — nav.projects
    const homeUrl = absolute(localePath('/'))
    const items = [{ name: t('logo.label'), url: homeUrl }]
    if (options.breadcrumbs.projects)
      items.push({ name: t('nav.projects'), url: `${homeUrl}#projects` })
    items.push({ name: options.breadcrumbs.name, url: canonical.value })
    scripts.push({
      type: 'application/ld+json',
      innerHTML: serializeJsonLd(buildBreadcrumbStructuredData(items)),
    })
  }

  if (options.schema) {
    const lang = current
    let data: object
    if (options.schema === 'home') {
      const serviceTitles = serviceBlocks.flatMap(({ id, items }) => [
        t(`services.blocks.${id}.title`),
        ...items.map((item) => t(`services.blocks.${id}.items.${item}.title`)),
      ])
      data = buildHomeStructuredData({
        origin,
        name: t('logo.label'),
        // Названия обеих локалей: словари подгружаются лениво (чужой локали на странице нет), поэтому brandNames из config/site.ts;
        // совпадение с logo.label проверяет tests/unit/locales.test.ts.
        alternateNames: [brandNames.ru, brandNames.en],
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
        homeUrl: absolute(localePath('/')),
        orgName: t('logo.label'),
        name: t('case.h1'),
        description: options.description ?? '',
        url: canonical.value,
        lang,
      })
    }
    scripts.unshift({ type: 'application/ld+json', innerHTML: serializeJsonLd(data) })
  }

  if (scripts.length) useHead({ script: scripts })
}
