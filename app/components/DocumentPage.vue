<script setup lang="ts">
// DocumentPage — шаблон документов и 404 (в Figma отдельного компонента нет; «Служебные страницы»:
// RU Document 2151:3340 @1920 / 2151:3422 @380, RU 404 2151:3491 / 2151:3575, EN Document 2151:6664 / 2151:6759,
// EN 404 2151:6826 / 2151:6923). Промежуточных фреймов нет: ТЗ → «Документы и 404».
// Состав: NavBar, Page header (h1 — Р56), тело (Text 3 Black, до 806 px), опциональная кнопка, Footer.
// Страница передаёт только title и содержимое:
//   <DocumentPage :title="$t('footer.privacy')" />                       — текст «Документ готовится» (Р19)
//   <DocumentPage :title="$t('notFound.title')" :button-text="$t('notFound.button')" button-to="/">
//     {{ $t('notFound.text') }}
//   </DocumentPage>
// Слот по умолчанию — тело, слот action — своя кнопка вместо buttonText/buttonTo.
// Текст и кнопка: на 1920 и 380 — как во фреймах (x = 60 и x = 10), на 1440…768 — по левому краю заголовка
// Page header (42/40/34/32) — ТЗ → «Документы и 404».
// Вертикальные отступы — px как на фрейме 1920 для ≥ 1024 и как на 380 для < 1024.
// Структурированный документ (Н102): sections → h2 + p/ul/ol. Стилей заголовков разделов и списков в Figma нет,
// собрано на токенах «временно до В25»; слот по умолчанию (404) имеет приоритет над sections.
// Н104 (владелец 02.12.2026, заменяет раскладку Н103): на ≥ 1024 слева липкое оглавление по разделам с заголовком
// (подсветка текущего), справа колонка текста ≈ 70 знаков, заголовки разделов в тексте; документ без заголовков
// (согласия) — без оглавления, текст в той же колонке. < 1024 — одна колонка, над текстом раскрывающееся
// «Содержание» (<details>, без JS). TODO(question): new Н104 — подтвердить владельцу и дизайнеру.
// TODO(question): В25 — оба шаблона ждут проверки дизайнером; пока как во фреймах Figma.

export type DocBlock =
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[]; start?: number }
export type DocSection = { heading?: string; blocks: DocBlock[] }

const props = defineProps<{
  /** Заголовок Page header (h1). */
  title: string
  /** Строка редакции под заголовком («Редакция от 01.12.2026»). */
  edition?: string
  /** Структурированный документ (Н102); секция без heading — вступление. Без sections — заглушка (Р19). */
  sections?: DocSection[]
  /** Текст кнопки Primary (404). */
  buttonText?: string
  /** Ссылка кнопки (локализуется). */
  buttonTo?: string
  /** Только песочница /__kit: NavBar в потоке, а не fixed. */
  staticNav?: boolean
}>()

const slots = useSlots()
const { scrollToId, isModifiedClick } = useScrollTo()

// Структурированный документ — только без слота по умолчанию (слот 404 приоритетнее, Н102)
const structured = computed(() => !!props.sections?.length && !slots.default)

// Н104: стабильные id разделов с заголовком — section-<номер по порядку среди разделов с заголовком>
// (вступление без заголовка номера не получает и в оглавление не входит). TODO(question): new Н104
const sectionIds = computed(() => {
  let n = 0
  return (props.sections ?? []).map((section) => (section.heading ? `section-${++n}` : undefined))
})
const toc = computed(() =>
  (props.sections ?? []).flatMap((section, i) => {
    const id = sectionIds.value[i]
    return section.heading && id ? [{ id, heading: section.heading }] : []
  }),
)

// ---------- Н104: подсветка текущего раздела ----------
// Текущий — последний раздел, верх которого поднялся выше линии чтения (треть окна сверху). Наблюдатель срабатывает,
// когда верх раздела пересекает эту линию (нижняя граница корня сдвинута на 2/3 окна). До первого раздела — без подсветки.
// На сервере и до монтирования активного нет — разметка SSR и первого рендера клиента одинакова; без JS оглавление
// просто без подсветки. TODO(question): new Н104
const READING_LINE = 1 / 3
const active = ref<string | null>(null)
let observer: IntersectionObserver | null = null

function updateActive() {
  const line = window.innerHeight * READING_LINE // getBoundingClientRect — в пикселях окна (Н50, utils/siteZoom.ts)
  let current: string | null = null
  for (const { id } of toc.value) {
    const el = document.getElementById(id)
    if (!el || el.getBoundingClientRect().top > line) break
    current = id
  }
  active.value = current
}

function observe() {
  observer?.disconnect()
  observer = null
  if (!structured.value || !toc.value.length || typeof IntersectionObserver === 'undefined') {
    active.value = null
    return
  }
  observer = new IntersectionObserver(updateActive, {
    rootMargin: `0px 0px -${(1 - READING_LINE) * 100}% 0px`,
  })
  for (const { id } of toc.value) {
    const el = document.getElementById(id)
    if (el) observer.observe(el)
  }
  updateActive()
}

onMounted(observe)
watch(toc, () => nextTick(observe))
onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})

// Переход по ссылке оглавления: плавно, без движения при prefers-reduced-motion (useScrollTo); с учётом scroll-margin.
// Адрес получает #section-<n> без новой записи истории (состояние роутера сохраняется); фокус — на заголовок раздела,
// чтобы Tab и читалка продолжали с него. Ctrl/Cmd-клик — как обычная ссылка. Без JS — обычный переход по якорю.
function onTocClick(event: MouseEvent, id: string) {
  if (isModifiedClick(event)) return
  if (!scrollToId(id)) return
  event.preventDefault()
  history.replaceState(history.state, '', `#${id}`)
  document.getElementById(id)?.querySelector('h2')?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="document-page">
    <NavBar :static-position="staticNav" />
    <main class="document-page__main">
      <PageHeader :title="title" />
      <section class="document-page__body">
        <!-- Н104: ≥ 1024 — колонки «оглавление | текст»; документ без заголовков — левая колонка пустая -->
        <div v-if="structured" class="document-page__doc">
          <nav
            v-if="toc.length"
            class="document-page__toc document-page__toc--aside"
            :aria-label="$t('document.toc')"
          >
            <!-- Подпись — не заголовок: порядок h1 (Page header) → h2 (разделы) не нарушается; имя nav — aria-label -->
            <p class="document-page__toc-label" aria-hidden="true">{{ $t('document.toc') }}</p>
            <ul class="document-page__toc-list">
              <li v-for="item in toc" :key="item.id">
                <a
                  :href="`#${item.id}`"
                  class="document-page__toc-link"
                  :class="{ 'document-page__toc-link--active': active === item.id }"
                  :aria-current="active === item.id ? 'location' : undefined"
                  @click="onTocClick($event, item.id)"
                  >{{ item.heading }}</a
                >
              </li>
            </ul>
          </nav>
          <div class="document-page__text document-page__text--doc">
            <p v-if="edition" class="document-page__edition">{{ edition }}</p>
            <!-- Н104: < 1024 — свёрнутое оглавление над текстом, без JS -->
            <details v-if="toc.length" class="document-page__toc-m">
              <summary class="document-page__toc-summary">
                {{ $t('document.toc') }}
                <ArrowIcon class="document-page__toc-arrow" />
              </summary>
              <nav class="document-page__toc" :aria-label="$t('document.toc')">
                <ul class="document-page__toc-list">
                  <li v-for="item in toc" :key="item.id">
                    <a
                      :href="`#${item.id}`"
                      class="document-page__toc-link"
                      :class="{ 'document-page__toc-link--active': active === item.id }"
                      :aria-current="active === item.id ? 'location' : undefined"
                      @click="onTocClick($event, item.id)"
                      >{{ item.heading }}</a
                    >
                  </li>
                </ul>
              </nav>
            </details>
            <section
              v-for="(section, si) in sections"
              :id="sectionIds[si]"
              :key="si"
              class="document-page__section"
            >
              <!-- Н104: заголовок раздела — в тексте, над разделом; tabindex −1 — цель фокуса при переходе из оглавления -->
              <h2 v-if="section.heading" class="document-page__heading" tabindex="-1">
                {{ section.heading }}
              </h2>
              <template v-for="(block, bi) in section.blocks" :key="bi">
                <p v-if="block.type === 'p'" class="document-page__p">{{ block.text }}</p>
                <ul v-else-if="block.type === 'ul'" class="document-page__list">
                  <li v-for="(item, ii) in block.items" :key="ii">{{ item }}</li>
                </ul>
                <ol v-else class="document-page__list" :start="block.start">
                  <li v-for="(item, ii) in block.items" :key="ii">{{ item }}</li>
                </ol>
              </template>
            </section>
          </div>
        </div>
        <div v-else class="document-page__text">
          <slot>{{ $t('document.placeholder') }}</slot>
        </div>
        <div v-if="$slots.action || (buttonText && buttonTo)" class="document-page__action">
          <slot name="action">
            <Button type="primary" device="auto" :to="buttonTo">{{ buttonText }}</Button>
          </slot>
        </div>
      </section>
    </main>
    <Footer />
  </div>
</template>

<style scoped>
/*
 * Отступы секции Body — Figma 2151:3420 (Document) / 2151:3571 (404) @1920 и 2151:3489 / 2151:3642 @380.
 * Верх: 80 → 36; текст → кнопка: 36 → 20; низ: 200 → 120 (Section 316 − 80 − 36 = 200; 176 − 36 − 20 = 120).
 * Левый паддинг: 10 @380 и 60 @1920 — фреймы; 768…1440 — левый паддинг Page header своей ширины.
 */
.document-page {
  --_dp-top: 36px; /* Figma 2151:3421 @380 */
  --_dp-gap: 20px; /* Figma 2151:3644 @380 */
  --_dp-bottom: 120px; /* Figma 2151:3489 @380 */
  --_dp-left: 10px; /* Figma 2151:3490 @380: x=10 */
  --_dp-right: 30px; /* Figma 2151:3490 @380: 380 − 10 − 340 = 30 (текст шириной 340) */

  /*
   * TODO(question): new Н104 — типографика и отступы структурированного документа «свободнее» (владелец 02.12.2026),
   * значения вне кита — Н104, подтвердить дизайнеру (В25).
   */
  /* Н104: между разделами — --space-80 (48/52/60/64/80 на 768…1920; 2× прежнего --space-40). На 380 --space-80 = 10
     (шкала кита немонотонна), поэтому база — --space-72 = 48 */
  --_dp-section-gap: var(--space-72);
  /* Н104: зона показанного навбара — поле + капсула + поле, как --_hm-scroll-margin главной и #form (Н17):
     заголовок раздела после перехода из оглавления не под навбаром */
  --_dp-scroll-margin: 88px; /* 12 + 64 + 12: NavBar 35:2546 @380, Н17; Н50 — высота навбара 80 → 64 */

  min-width: 0;
}

.document-page__body {
  box-sizing: border-box;
  max-width: var(--container-max-width); /* Р24 */
  margin-inline: auto;
  padding: var(--_dp-top) var(--_dp-right) var(--_dp-bottom) var(--_dp-left);
}

.document-page__text {
  max-width: 806px; /* Figma 2151:3421 @1920 */
  color: var(--color-black);
  font-size: var(--fs-txt-3);
  line-height: var(--lh-txt-3);
  font-weight: var(--fw-regular);
}

/*
 * Н104: колонка текста структурированного документа. Кегль — Text 3, как было: на экране (zoom 0.8, Н50) это 16 / 19 / 21 / 26 px
 * на 1024 / 1280 / 1440 / 1920 — уже не меньше 16–18 px из исследования; Text 1 дал бы 29 / 32 / 35 / 45 px — кегль подзаголовка.
 * Межстрочный безразмерный 1.6 (исследование: 1,5–1,75) — Н104, подтвердить дизайнеру.
 */
.document-page__text--doc {
  /* Н104, исследование 02.12.2026: 70–75 знаков. ch — ширина «0», у Onest она шире средней буквы: замер на 1024…1920
     58ch = ≈ 70 знаков RU и ≈ 80 EN в полной строке (68–72ch дали бы 82–84 RU / 93–96 EN) */
  max-width: 58ch;
  min-width: 0;
  line-height: 1.6;
}

/* Н102, временно до В25: строка редакции — Text 4, Gray 700 */
.document-page__edition {
  margin: 0 0 var(--space-40);
  color: var(--color-gray-700);
  font-size: var(--fs-txt-4);
  line-height: var(--lh-txt-4);
}

.document-page__section {
  scroll-margin-top: var(--_dp-scroll-margin);
}

.document-page__section + .document-page__section {
  margin-top: var(--_dp-section-gap);
}

/* Н104: заголовок раздела — Heading 4 (≥ 24 px на всех ширинах), вес medium; до текста — --space-24 (12…24) */
.document-page__heading {
  margin: 0 0 var(--space-24);
  font-size: var(--fs-h4);
  line-height: var(--lh-h4);
  font-weight: var(--fw-medium);
  overflow-wrap: anywhere;
}

/* Фокус на заголовке ставит только переход из оглавления (tabindex −1); обводка — лишь после клавиатуры (:focus-visible) */
.document-page__heading:focus:not(:focus-visible) {
  outline: none;
}

.document-page__p,
.document-page__list {
  margin: 0;
  overflow-wrap: anywhere; /* длинные адреса, URL, e-mail — без горизонтальной прокрутки */
}

/* Н104: между абзацами и списками — --space-20 (8/12/13/15/16/20) */
.document-page__p + .document-page__p,
.document-page__p + .document-page__list,
.document-page__list + .document-page__p,
.document-page__list + .document-page__list {
  margin-top: var(--space-20);
}

.document-page__list {
  padding-inline-start: var(--space-36); /* место под маркер «10.» на всех ширинах */
}

/* Н102, временно до В25: ul сразу после ol — подпункты, сдвиг на тот же --space-36 */
.document-page__list:is(ol) + .document-page__list:is(ul) {
  margin-inline-start: var(--space-36);
}

.document-page__list li + li {
  margin-top: var(--space-8);
}

.document-page__action {
  margin-top: var(--_dp-gap);
  display: flex;
}

/* ---------- Н104: оглавление. TODO(question): new Н104 ---------- */
.document-page__toc--aside {
  display: none; /* < 1024 — свёрнутое оглавление над текстом */
}

.document-page__toc-label {
  margin: 0 0 var(--space-24);
  color: var(--color-black);
  font-size: var(--fs-caption-2);
  line-height: var(--lh-caption-2);
  font-weight: var(--fw-medium); /* Caption 2 */
}

/* Полоса слева, как у оглавлений Яндекса и GitHub: дорожка Gray 300, у текущего раздела — Blue 500.
   Толщина 2px на экране — как обводка фокуса (base.css, Р46); на ≥ 1024 делится на zoom (Н50), иначе 1 px. */
.document-page__toc-list {
  --_dp-toc-rule: calc(2px / var(--site-zoom));

  margin: 0;
  padding: 0;
  list-style: none;
  border-inline-start: var(--_dp-toc-rule) solid var(--color-gray-300);
}

.document-page__toc-link {
  display: block;
  margin-inline-start: calc(-1 * var(--_dp-toc-rule));
  padding-block: var(--space-8);
  padding-inline: var(--space-16) var(--space-8);
  border-inline-start: var(--_dp-toc-rule) solid transparent;
  color: var(--color-gray-700);
  font-size: var(--fs-txt-4);
  line-height: var(--lh-txt-4);
  text-decoration: none;
  overflow-wrap: anywhere;
  cursor: pointer;
  transition:
    color 300ms ease-out,
    border-color 300ms ease-out;
}

/* Фокус с клавиатуры (Р46, Н98): обводка внутрь — у прокручиваемой колонки она не обрезается */
.document-page__toc-link:focus-visible {
  outline-offset: calc(-1 * var(--_dp-toc-rule));
}

.document-page__toc-link--active {
  border-inline-start-color: var(--color-blue-500);
  color: var(--color-black);
}

@media (pointer: fine) {
  .document-page__toc-link:hover {
    color: var(--color-black);
  }
}

/* < 1024: <details> «Содержание» — белая плашка на сером фоне страницы, стрелка Icon/Arrow Up Right (2043:1774):
   свёрнуто — вниз, раскрыто — вверх */
.document-page__toc-m {
  margin: 0 0 var(--_dp-section-gap);
  padding: var(--space-28);
  border-radius: var(--radius-20);
  background-color: var(--color-white);
}

.document-page__toc-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-16);
  color: var(--color-black);
  font-size: var(--fs-caption-1);
  line-height: var(--lh-caption-1);
  font-weight: var(--fw-medium); /* Caption 1 */
  list-style: none;
  cursor: pointer;
}

.document-page__toc-summary::-webkit-details-marker {
  display: none;
}

.document-page__toc-arrow {
  transform: rotate(135deg); /* ↗ → ↓ */
  transition: transform 300ms ease-out;
}

.document-page__toc-m[open] .document-page__toc-arrow {
  transform: rotate(-45deg); /* ↗ → ↑ */
}

.document-page__toc-m .document-page__toc {
  margin-top: var(--space-28);
}

.document-page__toc-m .document-page__toc-link {
  padding-block: var(--space-10);
  font-size: var(--fs-txt-3);
  line-height: var(--lh-txt-3);
}

@media (min-width: 768px) {
  .document-page {
    --_dp-left: 32px; /* Figma 2141:277 @768 */
    --_dp-right: 32px;
    --_dp-section-gap: var(--space-80); /* Н104: 48 */
    --_dp-scroll-margin: 96px; /* 16 + 64 + 16: NavBar 2064:1584 @768, Н17 */
  }
}

@media (min-width: 1024px) {
  .document-page {
    --_dp-top: 80px; /* Figma 2151:3421 @1920 */
    --_dp-gap: 36px; /* Figma 2151:3573 @1920 */
    --_dp-bottom: 200px; /* Figma 2151:3342 @1920 */
    --_dp-left: 34px; /* Figma 2141:247 @1024 */
    --_dp-right: var(
      --space-60
    ); /* Figma 2151:3420 @1920: текст x=60, правого поля нет — симметрично левому */
    --_dp-scroll-margin: 94px; /* 13 + 68 + 13: NavBar 2064:1472 @1024, Н17 */
  }

  /*
   * Н104: колонки «оглавление | текст». TODO(question): new Н104 — подтвердить дизайнеру (В25).
   * Ширина оглавления — --space-280 + --space-80: 234 / 270 / 288 / 360 на 1024 / 1280 / 1440 / 1920,
   * на экране (zoom 0.8, Н50) 187 / 216 / 230 / 288 px — в диапазоне 240–300 исследования на 1440–1920.
   * Зазор — --space-80 (52 / 60 / 64 / 80). Левый край оглавления — по краю заголовка Page header (ТЗ «Документы и 404»).
   * Документ без заголовков: оглавления нет, текст во второй колонке на том же x.
   */
  .document-page__doc {
    display: grid;
    grid-template-columns: calc(var(--space-280) + var(--space-80)) minmax(0, 1fr);
    column-gap: var(--space-80);
    align-items: start;
  }

  .document-page__text--doc {
    grid-column: 2;
  }

  /*
   * Липкое оглавление. Капсула навбара (по центру, Н48) с колонкой по x не пересекается ни на одной ширине ≥ 1024:
   * правый край колонки 268 / 310 / 330 / 420, левый край капсулы ≈ 369 / 495 / 569 / 780 (локальные px; замер RU/EN 02.12.2026),
   * поэтому top — небольшой, как верхний паддинг Page header (--space-40), без учёта навбара.
   * Выше окна — своя прокрутка. Высота окна — с учётом zoom (Н50).
   */
  .document-page__toc--aside {
    display: block;
    grid-column: 1;
    grid-row: 1;
    position: sticky;
    top: var(--space-40);
    max-height: calc(100vh / var(--site-zoom) - 2 * var(--space-40));
    overflow: auto;
  }

  .document-page__toc-m {
    display: none;
  }
}

@media (min-width: 1280px) {
  .document-page {
    --_dp-left: 40px; /* Figma 2141:257 @1280 */
    --_dp-scroll-margin: 116px; /* 19 + 78 + 19: NavBar 2063:1514 @1280, Н17 */
  }
}

@media (min-width: 1440px) {
  .document-page {
    --_dp-left: 42px; /* Figma 2141:267 @1440 */
    --_dp-scroll-margin: 132px; /* 24 + 84 + 24: NavBar 2063:1402 @1440, Н17 */
  }
}

@media (min-width: 1920px) {
  .document-page {
    --_dp-left: var(--space-60); /* Figma 2151:3421 @1920: x=60 */
    --_dp-scroll-margin: 176px; /* 36 + 104 + 36: NavBar 35:2217 @1920, Н17 */
  }
}
</style>
