#!/usr/bin/env bash
# Н94: однократная настройка Yandex Cloud для приёма заявок. Идемпотентен: можно запускать повторно.
# Требует: yc (после yc init), node 22 + npm, заполненный cloud/.env.function. Ресурсы создаются в текущем каталоге (folder) yc.
# Порядок: сервисные аккаунты → бакет + срок хранения → функция → шлюз → сертификат → привязка домена.
# Если сертификат ещё не выпущен (нужна DNS-запись у регистратора), скрипт печатает её и завершается:
# добавьте запись, подождите и запустите скрипт ещё раз.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

need yc "установите Yandex Cloud CLI и выполните yc init (см. cloud/README.md)"
need node "нужен Node.js 22"
need npm "нужен Node.js 22"
need sed "нужна стандартная утилита sed"

FOLDER_ID="$(yc config get folder-id)"
[ -n "$FOLDER_ID" ] || die "yc не знает каталог: выполните yc init"
[ -f "$ENV_FILE" ] || die "нет файла $ENV_FILE. Скопируйте cloud/.env.function.example в cloud/.env.function и заполните SMTP_* и MAIL_*."
for k in SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS MAIL_FROM MAIL_TO; do
  [ -n "$(env_file_get "$k")" ] || die "в $ENV_FILE не заполнено $k"
done
echo "Каталог: $FOLDER_ID"
# Бакет — основная база заявок, владелец обязан их читать и удалять (Н94): без OWNER_ID политика закрыла бы бакет и от него.
if [ -z "${OWNER_ID:-}" ]; then
  die "не задан OWNER_ID — id вашего пользователя Yandex Cloud. Узнать: yc iam user-account get <ваш логин Яндекса> (поле id) или в консоли: «Управление доступом» → ваш аккаунт. Запуск: OWNER_ID=<id> bash cloud/setup.sh"
fi
case "$OWNER_ID" in *[!A-Za-z0-9]*) die "OWNER_ID должен состоять только из букв и цифр";; esac

# ---- сервисные аккаунты ----
ensure_sa() {
  local id
  id="$(yc iam service-account get --name "$1" --format json 2>/dev/null | json_get id || true)"
  if [ -z "$id" ]; then
    id="$(yc iam service-account create --name "$1" --format json | json_get id)"
  fi
  printf '%s' "$id"
}
say "Сервисные аккаунты"
SA_FN_ID="$(ensure_sa "$SA_FUNCTION")"; echo "$SA_FUNCTION: $SA_FN_ID"
SA_GW_ID="$(ensure_sa "$SA_GATEWAY")";  echo "$SA_GATEWAY: $SA_GW_ID"

# ---- бакет ----
say "Бакет $BUCKET"
if yc storage bucket get --name "$BUCKET" >/dev/null 2>&1; then
  echo "Бакет уже есть."
else
  # Без --public-read / --public-list бакет приватный; версионирование по умолчанию выключено.
  yc storage bucket create --name "$BUCKET" --default-storage-class standard >/dev/null
  echo "Бакет создан."
fi
yc storage bucket update --name "$BUCKET" --lifecycle-rules-from-file "$CLOUD_DIR/lifecycle.json" >/dev/null
echo "Удаление объектов leads/ через 1095 дней задано."

# Доступ функции только на загрузку (Н94). Роль на каталог не выдаётся: storage.uploader включает и чтение (storage.viewer).
# По документации Object Storage запрос сначала должен пройти IAM или ACL бакета, и только потом проверяется политика бакета.
# Поэтому: ACL бакета даёт сервисному аккаунту функции право записи, а политика бакета сужает его до s3:PutObject на leads/*
# (чтение, список и удаление для функции не подходят ни под одно правило и отклоняются).
# Владельцу (OWNER_ID) политика даёт список, чтение и удаление в leads/*.
# Сначала политика, потом ACL: если скрипт упадёт посередине, функция не должна остаться с неограниченной записью.
POLICY_TMP="$CLOUD_DIR/bucket-policy.rendered.tmp"
trap 'rm -f "$POLICY_TMP"' EXIT
# Владелец читает и удаляет заявки сам (ответы на запросы субъектов, отзыв согласия: удаление в течение 30 дней, ч. 5 ст. 21 152-ФЗ).
sed -e "s/@@SERVICE_ACCOUNT_ID@@/$SA_FN_ID/g" -e "s/@@BUCKET@@/$BUCKET/g" -e "s/@@OWNER_ID@@/$OWNER_ID/g" \
  "$CLOUD_DIR/bucket-policy.json" > "$POLICY_TMP"
yc storage bucket update --name "$BUCKET" --policy-from-file "$POLICY_TMP" >/dev/null
# Право записи через ACL бакета Object Storage не поддерживает (Unimplemented, проверено 01.12.2026), поэтому
# сервисному аккаунту функции выдаётся storage.uploader на каталог; каталог выделен под Mesto. Политика бакета
# всё равно пропускает от функции только s3:PutObject в leads/* (чтение, список, удаление отклоняются).
yc resource-manager folder add-access-binding "$FOLDER_ID" --role storage.uploader \
  --subject "serviceAccount:$SA_FN_ID" >/dev/null 2>&1 || true
echo "Права и политика заданы: $SA_FUNCTION — только PutObject в leads/*; владелец — полный доступ к бакету."

# ---- функция ----
say "Функция $FUNCTION_NAME"
yc serverless function get --name "$FUNCTION_NAME" >/dev/null 2>&1 || yc serverless function create --name "$FUNCTION_NAME" >/dev/null
# Функция остаётся приватной: вызывает её только шлюз через сервисный аккаунт.
deploy_function_version "$SA_FN_ID"
FUNCTION_ID="$(yc serverless function get --name "$FUNCTION_NAME" --format json | json_get id)"
yc serverless function add-access-binding --name "$FUNCTION_NAME" --role functions.functionInvoker --subject "serviceAccount:$SA_GW_ID" >/dev/null
echo "Роль functions.functionInvoker выдана $SA_GATEWAY"

# ---- шлюз ----
# Журнал шлюза отключён (--no-logging): в нём может быть IP посетителя, а документы обещают, что IP нигде не сохраняется.
say "API-шлюз $GATEWAY_NAME"
SPEC_TMP="$CLOUD_DIR/api-gateway.rendered.tmp"
trap 'rm -f "$SPEC_TMP" "$POLICY_TMP"' EXIT
sed -e "s/@@FUNCTION_ID@@/$FUNCTION_ID/" -e "s/@@SERVICE_ACCOUNT_ID@@/$SA_GW_ID/" "$CLOUD_DIR/api-gateway.yaml" > "$SPEC_TMP"
if yc serverless api-gateway get --name "$GATEWAY_NAME" >/dev/null 2>&1; then
  yc serverless api-gateway update --name "$GATEWAY_NAME" --spec "$SPEC_TMP" --no-logging >/dev/null
else
  yc serverless api-gateway create --name "$GATEWAY_NAME" --spec "$SPEC_TMP" --no-logging >/dev/null
fi
GW_JSON="$(yc serverless api-gateway get --name "$GATEWAY_NAME" --format json)"
GW_DOMAIN="$(printf '%s' "$GW_JSON" | json_get domain)"
echo "Служебный адрес шлюза: https://$GW_DOMAIN"

# ---- сертификат и свой домен ----
say "Сертификат Let's Encrypt для $DOMAIN"
CERT_JSON="$(yc certificate-manager certificate get --name "$CERT_NAME" --full --format json 2>/dev/null || true)"
if [ -z "$CERT_JSON" ]; then
  yc certificate-manager certificate request --name "$CERT_NAME" --domains "$DOMAIN" --challenge dns >/dev/null
  CERT_JSON="$(yc certificate-manager certificate get --name "$CERT_NAME" --full --format json)"
fi
CERT_ID="$(printf '%s' "$CERT_JSON" | json_get id)"
CERT_STATUS="$(printf '%s' "$CERT_JSON" | json_get status)"
echo "Статус сертификата: $CERT_STATUS"

print_dns() {
  echo
  echo "Добавьте у регистратора DNS-записи для mesto.studio (тип, имя, значение):"
  printf '%s' "$CERT_JSON" | node -e '
    let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
      for (const x of (JSON.parse(s).challenges || [])) {
        const d = x.dns_challenge;
        if (d) console.log("  " + d.type + "  " + d.name + "  " + d.value + "   (проверка владения доменом)");
      }
    });'
  echo "  CNAME  $DOMAIN.  $GW_DOMAIN.   (направляет домен на шлюз)"
}

if [ "$CERT_STATUS" != "ISSUED" ]; then
  print_dns
  echo
  echo "Сертификат ещё не выпущен. Когда DNS-записи появятся (обычно до часа), запустите bash cloud/setup.sh ещё раз:"
  echo "он привяжет домен к шлюзу."
  exit 0
fi

if printf '%s' "$GW_JSON" | grep -q "\"$DOMAIN\""; then
  echo "Домен $DOMAIN уже привязан к шлюзу."
else
  yc serverless api-gateway add-domain --name "$GATEWAY_NAME" --domain "$DOMAIN" --certificate-id "$CERT_ID" >/dev/null
  echo "Домен $DOMAIN привязан."
fi

say "Готово"
print_dns
echo
echo "Адрес для сайта: NUXT_PUBLIC_LEAD_URL=https://$DOMAIN/lead (переменная репозитория GitHub, см. cloud/README.md)"
