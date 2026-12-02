<script setup lang="ts">
// Preload шрифта Onest («Инфраструктура» → «Шрифт»).
// URL берётся из сборки (файлы в app/assets/fonts получают хеш), поэтому preload здесь, а не в nuxt.config.
// Н3 — решение владельца 20.11.2026: предзагружаются все четыре файла (latin и cyrillic, 400 и 500).
import onestCyrillic400 from '~/assets/fonts/onest-cyrillic-400-normal.woff2?url'
import onestCyrillic500 from '~/assets/fonts/onest-cyrillic-500-normal.woff2?url'
import onestLatin400 from '~/assets/fonts/onest-latin-400-normal.woff2?url'
import onestLatin500 from '~/assets/fonts/onest-latin-500-normal.woff2?url'

// <html lang> по локали — на всех страницах (ТЗ → «SEO»).
const { locale, locales } = useI18n()
const htmlLang = computed(() => {
  const current = locales.value.find(
    (item) => typeof item !== 'string' && item.code === locale.value,
  )
  return (typeof current === 'object' && current.language) || locale.value
})

// Н106 — решение владельца 02.12.2026: фавикон рисуем сами по знаку «М» из логотипа (файлы в public/), вместо ожидания дизайнера (Р41, В3).
const icons = [
  { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
  { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
  { rel: 'icon', type: 'image/png', sizes: '120x120', href: '/favicon-120.png' },
  { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
  { rel: 'manifest', href: '/site.webmanifest' },
]

useHead({
  htmlAttrs: { lang: htmlLang },
  link: [
    ...icons,
    ...[onestLatin400, onestLatin500, onestCyrillic400, onestCyrillic500].map((href) => ({
        rel: 'preload',
      as: 'font' as const,
      type: 'font/woff2',
      href,
      crossorigin: 'anonymous' as const,
    })),
  ],
})
</script>

<template>
  <NuxtRouteAnnouncer />
  <div class="site-page">
    <NuxtPage />
  </div>
  <!-- Cookie-баннер (Р22, Р40): один раз на всех страницах, fixed поверх; показ — useConsent().bannerOpen -->
  <CookieBanner />
</template>
