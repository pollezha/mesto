#!/bin/sh
# Собирает /etc/nginx/csp.conf при сборке образа nginx.
# Единственный встроенный скрипт страниц — window.__NUXT__ (config), он один и тот же на всех страницах:
# разрешается по хешу, без 'unsafe-inline' в script-src. Если скрипты разошлись или появился второй — сборка падает.
# Стили: Vue вшивает scoped-стили в <style> на каждой странице, хешами это не покрыть — style-src 'unsafe-inline'
# (Н42: решение владельца от 23.11.2026, вариант а).
set -eu

ROOT=/usr/share/nginx/html
HASH=""
for f in $(find "$ROOT" -name '*.html'); do
  n=$(grep -o '<script>' "$f" | wc -l)
  [ "$n" -le 1 ] || { echo "csp: в $f $n встроенных скриптов" >&2; exit 1; }
  [ "$n" -eq 1 ] || continue
  h=$(grep -o '<script>[^<]*</script>' "$f" | sed 's/^<script>//; s/<\/script>$//' | tr -d '\n' | openssl dgst -sha256 -binary | openssl base64 -A)
  if [ -z "$HASH" ]; then HASH="$h"; fi
  [ "$h" = "$HASH" ] || { echo "csp: хеш встроенного скрипта в $f отличается" >&2; exit 1; }
done
[ -n "$HASH" ] || { echo "csp: встроенный скрипт не найден" >&2; exit 1; }

GA_CONNECT="https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com"
YM_CONNECT="https://mc.yandex.ru https://mc.yandex.com"
# Н113 (docs/questions-log.md): тег грузится с mc.yandex.ru, но остальное Метрика шлёт на зеркало mc.yandex.com. Разрешаем только нужное по путям:
# скрипт отладки (штатная «Проверка счётчика») и картинку-хит /watch/ (запасной канал Safari/iOS). Не разрешаем
# tag_phono.js (коллтрекинг), advert.gif и sync_cookie_image_check* (синхронизация рекламных cookie), yandex.ru/an/ и фреймы.
YM_SCRIPT="https://mc.yandex.ru https://mc.yandex.com/metrika/tag_debug.js"
YM_IMG="https://mc.yandex.ru https://mc.yandex.com/watch/"

# Н94: заявки принимает Yandex Cloud (API Gateway api.mesto.studio). Если NUXT_PUBLIC_LEAD_URL задан при сборке образа,
# его origin добавляется в connect-src, а /api/lead на этом nginx отключается (404, см. nginx.conf). Не задан — как раньше.
LEAD_CONNECT=""
: > /etc/nginx/lead-disabled.conf
if [ -n "${NUXT_PUBLIC_LEAD_URL:-}" ]; then
  LEAD_ORIGIN=$(printf %s "$NUXT_PUBLIC_LEAD_URL" | sed -nE 's#^(https://[A-Za-z0-9.-]+(:[0-9]+)?)([/?].*)?$#\1#p')
  [ -n "$LEAD_ORIGIN" ] || { echo "csp: NUXT_PUBLIC_LEAD_URL должен быть https-адресом, получено: $NUXT_PUBLIC_LEAD_URL" >&2; exit 1; }
  LEAD_CONNECT=" $LEAD_ORIGIN"
  echo "return 404;" > /etc/nginx/lead-disabled.conf
fi

CSP="default-src 'self'; script-src 'self' 'sha256-$HASH' https://www.googletagmanager.com $YM_SCRIPT; style-src 'self' 'unsafe-inline'; img-src 'self' data: $YM_IMG https://www.google-analytics.com https://www.googletagmanager.com; font-src 'self'; connect-src 'self' $GA_CONNECT $YM_CONNECT$LEAD_CONNECT; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
printf 'add_header Content-Security-Policy "%s" always;\n' "$CSP" > /etc/nginx/csp.conf
echo "csp: sha256-$HASH, lead origin:${LEAD_CONNECT:- нет (заявки на /api/lead)}"
