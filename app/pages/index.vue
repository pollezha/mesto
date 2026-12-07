<script setup lang="ts">
// Главная — ТЗ → «Главная», «Общие правила» п. 3, 4, 9, «Интерактив», «SEO»; Р5, Р24, Р25, Р56, Р68; Н17, Н36.
// RU `/`, EN `/en`. Экраны (RU 1920 / 1440 / 1280 / 1024 / 768 / 380; EN в скобках):
// Header (hero) 35:2170 / 2063:1353 / 2063:1465 / 2064:1423 / 2064:1535 / 35:2469 (51:13656 / 2065:1487 / 2065:1664 / 2066:1738 / 2066:1915 / 51:13707);
// Menu (≥ 1024) 35:2171 / 2063:1354 / 2063:1466 / 2064:1424 (51:13657 / 2065:1488 / 2065:1665 / 2066:1739), на 768 слой hidden, на 380 нет;
// Projects 35:2175 / 2063:1358 / 2063:1470 / 2064:1428 / 2064:1540 / 35:2471 (51:13661 / 2065:1492 / 2065:1669 / 2066:1743 / 2066:1920 / 51:13709), Layout 35:2178 … 35:2474;
// Section (перебивка) 35:2204 / 2063:1389 / 2063:1501 / 2064:1459 / 2064:1571 / 35:2498 (51:13692 …);
// Services 35:2206 / 2063:1391 / 2063:1503 / 2064:1461 / 2064:1573 / 35:2500 (51:13694 / 2065:1525 / 2065:1702 / 2066:1776 / 2066:1953 / 51:13740), Layout 35:2209 … 35:2503;
// CTA + Footer 35:2214 / 2063:1399 / 2063:1511 / 2064:1469 / 2064:1581 / 35:2508 (52:15896 / 2065:1534 / 2065:1711 / 2066:1785 / 2066:1962 / 51:13748).
// Состав: NavBar, hero (h1, Р56), «Проекты» (h2 + 4 CaseCard), перебивка, «Услуги» (h2 + 4 ServicesBlock), CTA с формой, Footer.
const { t, locale } = useI18n()
const localePath = useLocalePath()
const { scrollToTop, isModifiedClick } = useScrollTo()

usePageSeo({
  title: t('meta.home.title'),
  description: t('meta.home.description'),
  alternates: true,
  schema: 'home',
})

// Н93 — владелец 30.11.2026: без доводки и экранов во всю высоту — непрерывный поток, как на странице «Услуги» (отменяет Н51/Н82
// на ≥ 1024; hero на главной ниже окна на поле + подпись + зазор + край первого кейса, Н100). TODO(question): new Н93

const homePath = computed(() => localePath('/'))
const isEn = computed(() => locale.value === 'en')

// Р68: на самой главной логотип в полосе Menu плавно прокручивает наверх (при reduced motion — без анимации).
// Без JS это обычная ссылка на главную своей локали.
function onLogo(event: MouseEvent) {
  if (isModifiedClick(event)) return
  event.preventDefault()
  scrollToTop()
}

const serviceTypes = ['branding', 'marketing', 'interfaces', 'support'] as const
</script>

<template>
  <div class="home">
    <NavBar />
    <main>
      <!-- Header: hero и полоса Menu поверх (≥ 1024, Р23) -->
      <div class="home__hero">
        <div class="home__menu">
          <a
            :href="homePath"
            class="home__menu-logo"
            :class="{ 'home__menu-logo--en': isEn }"
            @click="onLogo"
          >
            <Logo color="Blue" />
          </a>
          <Languages mode="light" />
        </div>
        <HeroGif />
      </div>

      <section id="projects" class="home__projects">
        <CaptionHeading class="home__caption-m" :num="$t('home.projects.num')">{{
          $t('home.projects.title')
        }}</CaptionHeading>
        <!-- Н64: на < 1024 кейсы — столбик по Figma 35:2474 @380 / 2064:1543 @768 (карусель Н56 снята) -->
        <div class="home__cases">
          <ul class="home__list">
            <li v-for="n in [1, 2, 3, 4] as const" :key="n" class="home__case-item">
              <!-- Н60: на ≥ 1024 подпись и кейс 1 — один экран (обёртка), на < 1024 обёртка не участвует в раскладке;
                   подпись для десктопа — второй экземпляр (скрыт на < 1024), верхний — для мобильной раскладки -->
              <div class="home__first">
                <CaptionHeading
                  v-if="n === 1"
                  class="home__caption-d"
                  :num="$t('home.projects.num')"
                  >{{ $t('home.projects.title') }}</CaptionHeading
                >
                <CaseCard :n="n" class="home__case" :class="`home__case--${n}`" />
              </div>
            </li>
          </ul>
        </div>
      </section>

      <!-- Н65: перебивка между «Проектами» и «Услугами» на всех ширинах; на < 1024 — крупнее и с воздухом
           (владелец 24.11.2026, см. стили ниже). TODO(question): new Н65 -->
      <Typing class="home__typing home__typing-d" />

      <section class="home__services">
        <CaptionHeading :num="$t('home.services.num')">{{
          $t('home.services.title')
        }}</CaptionHeading>
        <div class="home__services-list">
          <ServicesBlock v-for="type in serviceTypes" :key="type" :type="type" />
        </div>
      </section>
    </main>
    <ContactsCta overlap class="home__cta" />
    <Footer class="home__footer" />
  </div>
</template>

<style scoped>
/*
 * Раскладка главной — значения по фреймам из шапки файла; 380 — база, дальше ступени (Р4).
 * Токен — там, где он равен значению фрейма своей ширины; иначе сырое значение с node id.
 * Н36: Layout «Услуг» по содержимому на всех ширинах и локалях (лишние 168 px EN 1024, 2066:1779, не воспроизводятся).
 */
.home {
  --_hm-pad-y: var(--space-24); /* 12 — Figma 35:2471 @380; ≥ 768 — --space-60 */
  --_hm-cases-gap: var(--space-32); /* 20 — Figma 35:2474 @380; ≥ 768 — --space-48 */
  --_hm-sv-pad-y: 36px; /* Figma 35:2500 @380 (токена 36 на 380 нет); ≥ 768 — --space-60 */
  --_hm-sv-gap: var(--space-20); /* Figma 35:2503 @380 … 35:2209 @1920 */
  --_hm-scroll-margin: 88px; /* 12 + 64 + 12: NavBar 35:2546 @380, Н17 (как у #form); Н50 — высота навбара 80 → 64 */

  --_hm-pad-top: var(--_hm-pad-y); /* поле раздела «Проекты» сверху */
  --_hm-cap-h: var(
    --lh-h3
  ); /* высота подписи «Проекты» = её line-height (CaptionHeading: < 768 h3, ≥ 768 h5) */

  min-width: 0;
}

/* ---------- Header: полоса Menu поверх hero (в потоке не участвует) ---------- */
.home__hero {
  position: relative;
}

.home__menu {
  display: none; /* на 768 слой hidden (2064:1536), на 380 нет */
}

.home__menu-logo {
  display: block;
  flex-shrink: 0;
}

/* ---------- Секции ---------- */
.home__projects,
.home__services {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: var(--_hm-gap);
  width: 100%;
  max-width: var(--container-max-width); /* Р24 */
  min-width: 0;
  margin-inline: auto;
}

/* Н47, Н93: кейс 1 по высоте окна — резерв сверху над ним: scroll-margin раздела (навбар, Н17; после перехода к «Проектам»
   раздел стоит ниже края окна на эту величину) + поле раздела + подпись + зазор; см. --cc-avail-h-1 в CaseCard */
.home__projects {
  --cc-top-reserve: calc(
    var(--_hm-scroll-margin) + var(--_hm-pad-top) + var(--_hm-cap-h) + var(--_hm-gap)
  );
}

.home__services-list {
  display: flex;
  flex-direction: column;
  gap: var(--_hm-sv-gap);
}

@media (min-width: 768px) {
  .home {
    --_hm-pad-y: var(--space-60); /* 36 — Figma 2064:1540 @768 */
    --_hm-cases-gap: var(--space-48); /* 29 — Figma 2064:1543 @768 */
    --_hm-sv-pad-y: var(--space-60); /* 36 — Figma 2064:1573 @768 */
    --_hm-scroll-margin: 96px; /* 16 + 64 + 16: NavBar 2064:1584 @768, Н17 */
    --_hm-cap-h: var(--lh-h5);
  }
}

@media (min-width: 1024px) {
  .home {
    --_hm-scroll-margin: 94px; /* 13 + 68 + 13: NavBar 2064:1472 @1024, Н17 */
    --_hm-nav-pad: 13px; /* Н100: нижнее поле под капсулой, из суммы выше (Figma 2064:1472 @1024) */
    --_hm-menu-height: 93px; /* Figma 2064:1424 @1024: фиксированная, содержимое по центру */
    --_hm-logo-w: 151.191px; /* Figma 2064:1425 @1024 (RU) */
    --_hm-logo-w-en: 152.6px; /* Figma 2066:1740 @1024 (EN) */
  }

  .home__menu {
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    z-index: 1;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: var(--_hm-menu-height);
    max-width: var(--container-max-width); /* Р24 */
    margin-inline: auto;
    padding-inline: var(--space-60); /* 39 / 45 / 48 / 60 — Figma 2064:1424 … 35:2171 */
  }

  .home__menu-logo {
    width: var(--_hm-logo-w);
  }

  .home__menu-logo--en {
    width: var(--_hm-logo-w-en);
  }
}

@media (min-width: 1280px) {
  .home {
    --_hm-scroll-margin: 116px; /* 19 + 78 + 19: NavBar 2063:1514 @1280, Н17 */
    --_hm-nav-pad: 19px; /* Н100: нижнее поле под капсулой, из суммы выше (Figma 2063:1514 @1280) */
    --_hm-menu-height: 116px; /* Figma 2063:1466 @1280 */
    --_hm-logo-w: 172.79px; /* Figma 2063:1467 @1280 (RU) */
    --_hm-logo-w-en: 174.4px; /* Figma 2065:1666 @1280 (EN) */
  }
}

@media (min-width: 1440px) {
  .home {
    --_hm-scroll-margin: 132px; /* 24 + 84 + 24: NavBar 2063:1402 @1440, Н17 */
    --_hm-nav-pad: 24px; /* Н100: нижнее поле под капсулой, из суммы выше (Figma 2063:1402 @1440) */
    --_hm-menu-height: 131px; /* Figma 2063:1354 @1440 */
    --_hm-logo-w: 183.589px; /* Figma 2063:1355 @1440 (RU) */
    --_hm-logo-w-en: 185.3px; /* Figma 2065:1489 @1440 (EN) */
  }
}

@media (min-width: 1920px) {
  .home {
    --_hm-scroll-margin: 176px; /* 36 + 104 + 36: NavBar 35:2217 @1920, Н17 */
    --_hm-nav-pad: 36px; /* Н100: нижнее поле под капсулой, из суммы выше (Figma 35:2217 @1920) */
    --_hm-menu-height: 174.42px; /* Figma 35:2171 @1920 */
    --_hm-logo-w: 215.987px; /* Figma 35:2172 @1920 (RU) */
    --_hm-logo-w-en: 218px; /* Figma 51:13658 @1920 (EN) */
  }
}
/* ---------- Н64 (снимает карусель Н56) — владелец 24.11.2026: на < 1024 «Проекты» — кейсы друг за другом, как в Figma
   35:2474 @380 / 2064:1543 @768: кейс 1 Mobile Featured, кейсы 2–4 Stacked, промежуток --_hm-cases-gap. Разделы по содержимому,
   без scroll snap и высоты окна (Н56). Это база; на ≥ 1024 правила переопределяются. */
.home__projects {
  scroll-margin-top: var(--_hm-scroll-margin); /* ТЗ «Общие правила» п. 9, Н17 */
}

.home__list {
  display: flex;
  flex-direction: column;
  gap: var(--_hm-cases-gap); /* 20 / 29 — Figma 35:2474 @380 / 2064:1543 @768 */
  margin: 0;
  padding: 0;
  list-style: none;
}

.home__first {
  display: contents; /* Н60: обёртка «подпись + кейс 1» — только для ≥ 1024 */
}

.home .home__caption-d {
  display: none;
}

/* ---------- Н61 — владелец 24.11.2026: единый ритм мобильной главной («Единый ритм без фонов»), только < 1024.
   Один фон (Gray 100) до формы; одинаковые боковые поля у всех разделов (как у формы: 16 @380 / 24 @768 — Figma I2074:2565 @380,
   I2064:1582 @768) и один вертикальный интервал между разделами (hero → Проекты → перебивка → Услуги → форма) — --space-72
   (48 @380 / 43 @768). Hero — по содержимому, верхнее поле под навбар. Подписи разделов — «номер — линия — название».
   Нужно подтверждение дизайнера. TODO(question): new Н61 — владелец 24.11.2026: единый ритм мобильной главной */
.home {
  --_hm-m-x: var(--space-28); /* 16 — Figma I2074:2565 @380 */
  --_hm-rhythm: var(--space-72); /* 48 @380 / 43 @768 — один интервал между разделами */
  --_hm-pad-x: var(--_hm-m-x);
  --_hm-sv-pad-x: var(--_hm-m-x);
  --_hm-gap: var(--space-36); /* подпись → содержимое, 24 @380 / 22 @768 */
}

.home main {
  display: flex;
  flex-direction: column;
  gap: var(--_hm-rhythm);
  /* Н65 (владелец 30.11.2026): стык «Услуги → форма» чуть просторнее ритма — 72 @380 (< 768); с 768 — --_hm-cta-gap ниже */
  padding-bottom: calc(var(--space-72) + var(--space-36));
}

/* Н64: hero — первый экран: ~60 % высоты окна (Figma 35:2469 даёт 598 @380 / 720 @768 с пустотой ≈ 400 px под надписью —
   оценка по виду, нужно подтверждение дизайнера), надпись по центру под навбаром (зона навбара — --_hm-scroll-margin, Н17);
   боковое поле — как у разделов */
.home__hero {
  padding: var(--_hm-scroll-margin) var(--_hm-m-x) 0;
}

.home .home__hero :deep(.hero-gif) {
  min-height: 60svh;
}

.home .home__hero :deep(.hero-gif__text) {
  width: 100%; /* край надписи — поле раздела, как у остальных блоков (Figma: 353 из 380, 680 из 768) */
}

.home__projects,
.home__services {
  padding: 0 var(--_hm-m-x);
}

/* Н65 — владелец 24.11.2026: перебивка — отдельно между «Проектами» и «Услугами», крупно и с воздухом.
   Кегль — --fs-h3 / --lh-h3 (как надпись hero), поля по сетке --_hm-m-x (16 / 24), вертикальный воздух до соседних
   разделов = --space-280 (380: 240, 768: 168) — следующая ступень токена после --space-200 (владелец 24.11.2026:
   больше воздуха), симметрично сверху и снизу; из него вычтен зазор ритма. Высота не прыгает: слово резервируется в Typing.
   Владелец 30.11.2026 (< 768): чуть меньше воздуха у перебивки (≈168), стык Услуги → форма 72; с 768 без изменений.
   TODO(question): new Н65 */
.home .home__typing-d {
  box-sizing: border-box;
  width: 100%;
  /* < 768: воздух ≈168 @380 (--space-200 + --space-72) минус зазор ритма; с 768 — --space-280 (см. ниже) */
  padding: calc(var(--space-200) + var(--space-72) - var(--_hm-rhythm)) var(--_hm-m-x);
  font-size: var(--fs-h3);
  line-height: var(--lh-h3);
  overflow-wrap: anywhere; /* страховка на 360: слово nowrap не вылезает за поле */
}

@media (min-width: 768px) {
  .home {
    --_hm-m-x: var(--space-40); /* 24 — Figma I2064:1582 @768 */
  }

  .home .home__typing-d {
    padding-block: calc(
      var(--space-280) - var(--_hm-rhythm)
    ); /* 768 и шире — как было (Н65, 24.11.2026) */
  }
}

/* ---------- Н93 — владелец 30.11.2026: без доводки и экранов во всю высоту — непрерывный поток, как на странице «Услуги»
   (отменяет Н51/Н82 на ≥ 1024; hero ниже окна на поле + подпись + зазор + край кейса, Н100). Разделы по содержимому с отступами Figma своей ширины.
   TODO(question): new Н93 */
@media (min-width: 1024px) {
  /* Возврат значений ≥ 1024 после мобильной базы выше (Н61, Н64, Н65): как во фреймах 1024 … 1920 */
  .home {
    --_hm-pad-x: var(--space-20); /* 12 — Figma 2064:1540 @768 … 35:2175 @1920 */
    --_hm-sv-pad-x: var(--space-20);
    --_hm-gap: var(--space-48);
  }

  .home main {
    display: block;
    padding-bottom: 0;
  }

  .home__hero {
    padding: 0;
  }

  .home .home__hero :deep(.hero-gif__text) {
    width: calc(var(--_hero-text-width) / var(--site-zoom)); /* как в HeroGif (Н50) */
  }

  .home__projects {
    padding: var(--_hm-pad-y) var(--_hm-pad-x); /* Figma 2064:1540 @768 … 35:2175 @1920; якорь #projects — scroll-margin под навбар (Н17) */
  }

  .home__services {
    padding: var(--_hm-sv-pad-y) var(--_hm-sv-pad-x);
  }

  .home .home__caption-d {
    display: block;
  }

  /* Н65, владелец 07.12.2026: чуть больше воздуха, чтобы читалось как перебивка — среднее --space-200 и --space-280
     (240 @1920 вместо 200, как в Typing); боковые поля — как в Typing */
  .home .home__typing-d {
    padding: calc((var(--space-200) + var(--space-280)) / 2) var(--space-40);
    font-size: var(--fs-txt-1);
    line-height: var(--lh-txt-1);
    overflow-wrap: normal;
  }

  /* Н60: подпись и кейс 1 — один блок; кейсы на десктопе — колонка карточек, список и элементы в раскладке не участвуют */
  .home__list,
  .home__case-item {
    display: contents;
  }

  .home__first {
    display: flex;
    flex-direction: column;
    gap: var(--_hm-gap);
  }

  .home .home__caption-m {
    display: none;
  }

  .home__cases {
    display: flex;
    flex-direction: column;
    gap: var(
      --_hm-cases-gap
    ); /* кейсы 2–4 — как во фрейме, 29 @768 (2064:1543), на ≥ 1024 тот же шаг --space-48 */
  }

  /* Н100 — владелец 01.12.2026: hero ниже окна на (поле раздела + подпись + зазор + край карточки), чтобы внизу первого экрана
     были подпись «01 Проекты» и верхний край кейса 1. Уточнение владельца 02.12.2026: край — среднее двух ступеней кита
     (--space-80 и --space-200), промежуточной ступени нет (≈ 73 / 84 / 90 / 112 px карточки на экране после zoom);
     надпись — по центру видимой зоны, между низом навбара и верхом подписи «Проекты»: верхнее поле hero = низ капсулы навбара
     (--_hm-scroll-margin − нижнее поле --_hm-nav-pad, Н17) + поле раздела «Проекты» (--_hm-pad-top), box-sizing не даёт hero вырасти.
     Н50: единицы окна делим на --site-zoom. Владелец 07.12.2026: «Проекты» на первом экране занимают многовато — hero выше,
     край карточки — нижняя ступень --space-80 (≈ 42 / 48 / 51 / 64 px на экране). TODO(question): new Н100 */
  .home {
    --_hm-peek: var(--space-80);
    --_hm-hero-top: calc(
      var(--_hm-scroll-margin) - var(--_hm-nav-pad) + var(--_hm-pad-top)
    ); /* Н100: низ капсулы навбара + симметричное поле у подписи */
    /* Н100, дизайнер 07.12.2026: центр — по видимым буквам, а не по строкам: от низа капсулы до верха строчных = от низа
       выносных («у») до верха прописных «Проекты». Сдвиг вверх = половина разницы этих зазоров при центровке по строкам.
       Метрики Onest (em): ascent 0.97, descent 0.305, x-height 0.53125, cap 0.71875, выносной «у» 0.234375 —
       0.368125 = ascent − descent + «у» − x-height (надпись), 0.38625 = cap − (ascent − descent) / 2 (подпись) */
    --_hm-optical: calc(
      (0.368125 * var(--fs-h3) / var(--site-zoom) + 0.38625 * var(--fs-h5) - var(--lh-h5) / 2) / 2
    );
  }

  .home .home__hero :deep(.hero-gif) {
    box-sizing: border-box;
    padding-top: calc(var(--_hm-hero-top) - var(--_hm-optical));
    padding-bottom: var(--_hm-optical);
    height: calc(
      100vh / var(--site-zoom) - var(--_hm-pad-top) - var(--_hm-cap-h) - var(--_hm-gap) -
        var(--_hm-peek)
    );
    height: calc(
      100svh / var(--site-zoom) - var(--_hm-pad-top) - var(--_hm-cap-h) - var(--_hm-gap) -
        var(--_hm-peek)
    );
    min-height: min-content;
  }
}

/* Н93 (владелец 30.11.2026): стык «Услуги» → форма как на странице «Услуги». Расстояние от низа последнего блока услуг до
   верха CTA = нижнее поле .services (--_sv-last) + нижний отступ раздела (--_sv-pad) из services.vue:
   768 — 20 + 36 = 56 (Figma 2058:1363); 1024 — 64 + 40 = 104 (2109:3926); 1280 — 104 (2109:3870);
   1440 — 80 + 60 = 140 (2109:3814); 1920 — 120 + 60 = 180 (35:5110). < 768 не трогаем (48 против 40 на 380).
   Вместо Figma главной (36 / 39 / 45 / 48 / 60). */
@media (min-width: 768px) {
  .home main {
    padding-bottom: var(--_hm-cta-gap); /* 768 … 1023: у main нижнее поле ритма (Н61) */
  }
}

@media (min-width: 1024px) {
  .home main {
    padding-bottom: 0;
  }

  .home__services {
    padding-bottom: var(--_hm-cta-gap);
  }
}

@media (min-width: 768px) {
  .home {
    --_hm-cta-gap: 56px; /* Figma 2058:1363 @768 (/services: 20 + 36) */
  }
}

@media (min-width: 1024px) {
  .home {
    --_hm-cta-gap: 104px; /* Figma 2109:3926 @1024, 2109:3870 @1280 (/services: 64 + 40) */
  }
}

@media (min-width: 1440px) {
  .home {
    --_hm-cta-gap: 140px; /* Figma 2109:3814 @1440 (/services: 80 + 60) */
  }
}

@media (min-width: 1920px) {
  .home {
    --_hm-cta-gap: 180px; /* Figma 35:5110 @1920 (/services: 120 + 60) */
  }
}
</style>
