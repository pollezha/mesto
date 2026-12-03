<script setup lang="ts">
// Демо песочницы для DocumentPage: document — footer.privacy на обеих локалях; document-long — длинное
// название footer.consent на обеих локалях (как в PageHeaderDemo, Н80); structured — документ с оглавлением (Н104);
// structured-toc-open — то же с раскрытым «Содержанием» (< 1024, prop tocOpen только для песочницы);
// structured-plain — без заголовков, без оглавления; 404 — notFound.*. Служебный файл /__kit, на сайт не попадает.
import DocumentPage from '~/components/DocumentPage.vue'

const props = withDefaults(
  defineProps<{
    kind?:
      | 'document'
      | 'document-long'
      | 'structured'
      | 'structured-toc-open'
      | 'structured-plain'
      | 'not-found'
  }>(),
  {
    kind: 'document',
  },
)

const { t, locale } = useI18n()

// Демо-тексты структурированного документа (Н102): только для песочницы, не контент сайта.
const ru = locale.value === 'ru'
const sections = [
  {
    blocks: [
      {
        type: 'p' as const,
        text: ru
          ? 'Настоящий документ описывает порядок обработки данных. Связаться с оператором: hello@mesto.studio, https://mesto.studio/privacy/very/long/path/without/breaks.'
          : 'This document describes how data is processed. Contact the operator: hello@mesto.studio, https://mesto.studio/privacy/very/long/path/without/breaks.',
      },
    ],
  },
  {
    heading: ru ? '1. Какие данные мы собираем' : '1. What data we collect',
    blocks: [
      { type: 'p' as const, text: ru ? 'Мы обрабатываем:' : 'We process:' },
      {
        type: 'ul' as const,
        items: ru
          ? ['имя', 'адрес электронной почты', 'текст обращения']
          : ['name', 'email address', 'message text'],
      },
    ],
  },
  {
    heading: ru ? '2. Порядок обработки' : '2. Processing order',
    blocks: [
      {
        type: 'ol' as const,
        items: ru
          ? ['получение данных', 'передача оператору']
          : ['receiving data', 'passing to the operator'],
      },
      {
        type: 'ul' as const,
        items: ru ? ['только в\u00a0России', 'по запросу'] : ['Russia only', 'on request'],
      },
      {
        type: 'ol' as const,
        start: 3,
        items: ru ? ['удаление по запросу'] : ['deletion on request'],
      },
      { type: 'p' as const, text: ru ? 'Остальное — по запросу.' : 'The rest is on request.' },
    ],
  },
]

// Н104: документ без заголовков разделов (как согласия) — без оглавления, текст в той же колонке, что у документа с оглавлением
const plainSections = sections.map((section) => ({ blocks: section.blocks }))

const title = computed(() => {
  if (props.kind === 'not-found') return t('notFound.title')
  if (props.kind === 'document-long') return t('footer.consent')
  return t('footer.privacy')
})
</script>

<template>
  <DocumentPage
    v-if="kind === 'not-found'"
    static-nav
    :title="title"
    :button-text="t('notFound.button')"
    button-to="/"
  >
    {{ t('notFound.text') }}
  </DocumentPage>
  <DocumentPage
    v-else-if="kind === 'structured' || kind === 'structured-toc-open'"
    static-nav
    :toc-open="kind === 'structured-toc-open'"
    :title="t('footer.privacy')"
    :edition="ru ? 'Редакция от\u00a001.12.2026' : 'Version of 1 December 2026'"
    :sections="sections"
  />
  <DocumentPage
    v-else-if="kind === 'structured-plain'"
    static-nav
    :title="t('footer.consent')"
    :edition="ru ? 'Редакция от\u00a001.12.2026' : 'Version of 1 December 2026'"
    :sections="plainSections"
  />
  <DocumentPage v-else static-nav :title="title" />
</template>
