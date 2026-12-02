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
// Н103 (владелец 02.12.2026): на ≥ 1024 у документа с заголовками — строки «h2 слева | текст справа», см. стили.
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

// Н103: есть ли у документа хоть один заголовок раздела — тогда на ≥ 1024 две колонки, иначе одна на всю ширину
const hasHeadings = computed(() => !!props.sections?.some((section) => section.heading))
</script>

<template>
  <div class="document-page">
    <NavBar :static-position="staticNav" />
    <main class="document-page__main">
      <PageHeader :title="title" />
      <section class="document-page__body">
        <div
          class="document-page__text"
          :class="{
            'document-page__text--doc': !!sections?.length && !$slots.default,
            'document-page__text--cols': hasHeadings && !$slots.default,
          }"
        >
          <slot>
            <template v-if="sections?.length">
              <p v-if="edition" class="document-page__edition">{{ edition }}</p>
              <section
                v-for="(section, si) in sections"
                :key="si"
                class="document-page__section"
              >
                <!-- Н103: ≥ 1024 — слева h2, справа .document-page__content; < 1024 — друг под другом -->
                <!-- Н102, временно до В25: h2 на --fs-h5/--lh-h5, вес medium -->
                <h2 v-if="section.heading" class="document-page__heading">{{ section.heading }}</h2>
                <div class="document-page__content">
                  <template v-for="(block, bi) in section.blocks" :key="bi">
                    <p v-if="block.type === 'p'" class="document-page__p">{{ block.text }}</p>
                    <ul v-else-if="block.type === 'ul'" class="document-page__list">
                      <li v-for="(item, ii) in block.items" :key="ii">{{ item }}</li>
                    </ul>
                    <ol v-else class="document-page__list" :start="block.start">
                      <li v-for="(item, ii) in block.items" :key="ii">{{ item }}</li>
                    </ol>
                  </template>
                </div>
              </section>
            </template>
            <template v-else>{{ $t('document.placeholder') }}</template>
          </slot>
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

/* Н102, временно до В25: интервалы и стили собраны на токенах, без новых значений */
.document-page__edition {
  margin: 0 0 var(--space-40);
  color: var(--color-gray-700);
  font-size: var(--fs-txt-4);
  line-height: var(--lh-txt-4);
}

.document-page__section + .document-page__section {
  margin-top: var(--space-40);
}

.document-page__heading {
  margin: 0 0 var(--space-16);
  font-size: var(--fs-h5);
  line-height: var(--lh-h5);
  font-weight: var(--fw-medium);
  overflow-wrap: anywhere;
}

.document-page__content {
  min-width: 0;
}

.document-page__p,
.document-page__list {
  margin: 0;
  overflow-wrap: anywhere; /* длинные адреса, URL, e-mail — без горизонтальной прокрутки */
}

.document-page__p + .document-page__p,
.document-page__p + .document-page__list,
.document-page__list + .document-page__p,
.document-page__list + .document-page__list {
  margin-top: var(--space-12);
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

/* Н103: документ с заголовками — на ≥ 1024 строки «заголовок | текст», текст на всю оставшуюся ширину (слот 404 — как раньше) */
@media (min-width: 1024px) {
  /* Н103: структурированный документ — на всю ширину контейнера; без заголовков (согласия) это одна колонка от левого края */
  .document-page__text--doc {
    max-width: none; /* вместо 806 px (Figma 2151:3421 @1920) */
  }

  .document-page__text--cols {
    /*
     * TODO(question): new Н103 — подтвердить дизайнеру (В25). Точной аналогии на сайте нет: у Services-сетки колонки
     * равные, у Footer и ContactsCta — по содержимому. Левая колонка = треть контейнера, зазор — --space-40
     * (как отступ CaptionHeading справа и боковые поля страниц: 40 @1920 … 24 @1024).
     */
    --_dp-gap-cols: var(--space-40);
    --_dp-lead: calc((100% - var(--_dp-gap-cols)) / 3);
  }

  .document-page__text--cols .document-page__edition {
    padding-inline-start: calc(var(--_dp-lead) + var(--_dp-gap-cols)); /* строка редакции — над правой колонкой */
  }

  .document-page__text--cols .document-page__section {
    display: grid;
    grid-template-columns: var(--_dp-lead) minmax(0, 1fr);
    column-gap: var(--_dp-gap-cols);
    align-items: start;
  }

  .document-page__text--cols .document-page__heading {
    grid-column: 1;
    margin: 0;
    position: sticky;
    top: var(--_dp-sticky);
  }

  .document-page__text--cols .document-page__content {
    grid-column: 2;
  }
}

@media (min-width: 768px) {
  .document-page {
    --_dp-left: 32px; /* Figma 2141:277 @768 */
    --_dp-right: 32px;
  }
}

@media (min-width: 1024px) {
  .document-page {
    --_dp-top: 80px; /* Figma 2151:3421 @1920 */
    --_dp-gap: 36px; /* Figma 2151:3573 @1920 */
    --_dp-bottom: 200px; /* Figma 2151:3342 @1920 */
    --_dp-sticky: 94px; /* заголовок раздела под навбаром: как scroll-margin ContactsCta, NavBar 2064:1472 @1024 (Н17) */
    --_dp-left: 34px; /* Figma 2141:247 @1024 */
    --_dp-right: var(
      --space-60
    ); /* Figma 2151:3420 @1920: текст x=60, правого поля нет — симметрично левому */
  }
}

@media (min-width: 1280px) {
  .document-page {
    --_dp-sticky: 116px; /* NavBar 2063:1514 @1280, Н17 */
    --_dp-left: 40px; /* Figma 2141:257 @1280 */
  }
}

@media (min-width: 1440px) {
  .document-page {
    --_dp-sticky: 132px; /* NavBar 2063:1402 @1440, Н17 */
    --_dp-left: 42px; /* Figma 2141:267 @1440 */
  }
}

@media (min-width: 1920px) {
  .document-page {
    --_dp-sticky: 176px; /* NavBar 35:2217 @1920, Н17 */
    --_dp-left: var(--space-60); /* Figma 2151:3421 @1920: x=60 */
  }
}
</style>
