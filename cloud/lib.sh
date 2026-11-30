#!/usr/bin/env bash
# Н94: общие настройки и функции для setup.sh и deploy-function.sh (подключается через source, сам не запускается).
# Любое значение можно переопределить переменной окружения: BUCKET=my-name bash cloud/setup.sh

CLOUD_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$CLOUD_DIR/.." && pwd)"

DOMAIN="${DOMAIN:-api.mesto.studio}"
BUCKET="${BUCKET:-mesto-studio-leads}"          # имя бакета уникально во всём Yandex Cloud
FUNCTION_NAME="${FUNCTION_NAME:-mesto-lead}"
GATEWAY_NAME="${GATEWAY_NAME:-mesto-api}"
SA_FUNCTION="${SA_FUNCTION:-mesto-lead-fn}"     # функция: запись в бакет
SA_GATEWAY="${SA_GATEWAY:-mesto-lead-gw}"       # шлюз: вызов функции
CERT_NAME="${CERT_NAME:-mesto-api-cert}"
S3_ENDPOINT_URL="${S3_ENDPOINT_URL:-https://storage.yandexcloud.net}"
ENV_FILE="${ENV_FILE:-$CLOUD_DIR/.env.function}"
FUNCTION_DIST="$ROOT_DIR/cloud/lead-function/dist"

say() { printf '\n== %s\n' "$*"; }
die() { printf 'Ошибка: %s\n' "$*" >&2; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || die "не найдена команда $1: $2"; }

# Достаёт поле из JSON со stdin: json_get 'a.b.c' (пусто, если нет).
json_get() {
  node -e '
    let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
      let v = JSON.parse(s || "null");
      for (const k of process.argv[1].split(".")) { v = v == null ? undefined : v[k]; }
      process.stdout.write(v == null ? "" : String(v));
    });' "$1"
}

# Значение переменной из файла окружения функции (без кавычек), пусто если нет.
env_file_get() {
  local line
  line="$(grep -E "^$1=" "$ENV_FILE" | tail -n1 || true)"
  line="${line#*=}"; line="${line%$'\r'}"
  case "$line" in \'*\') line="${line:1:${#line}-2}";; \"*\") line="${line:1:${#line}-2}";; esac
  printf '%s' "$line"
}

# Заполняет массив ENV_ARGS флагами --environment; S3_BUCKET и S3_ENDPOINT подставляются, если пусты.
build_env_args() {
  [ -f "$ENV_FILE" ] || die "нет файла $ENV_FILE. Скопируйте cloud/.env.function.example в cloud/.env.function и заполните."
  ENV_ARGS=()
  local seen_bucket=0 seen_endpoint=0 line key val
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in ''|\#*) continue;; esac
    key="${line%%=*}"; val="$(env_file_get "$key")"
    if [ "$key" = S3_BUCKET ]; then seen_bucket=1; [ -n "$val" ] || val="$BUCKET"; fi
    if [ "$key" = S3_ENDPOINT ]; then seen_endpoint=1; [ -n "$val" ] || val="$S3_ENDPOINT_URL"; fi
    [ -n "$val" ] || continue
    case "$val" in *,*|*'"'*) die "значение $key содержит запятую или двойную кавычку: yc так не передать";; esac
    ENV_ARGS+=(--environment "$key=$val")
  done < "$ENV_FILE"
  [ "$seen_bucket" = 1 ] || ENV_ARGS+=(--environment "S3_BUCKET=$BUCKET")
  [ "$seen_endpoint" = 1 ] || ENV_ARGS+=(--environment "S3_ENDPOINT=$S3_ENDPOINT_URL")
}

# Собирает функцию и создаёт новую версию. Аргумент — id сервисного аккаунта функции.
deploy_function_version() {
  local sa_id="$1"
  say "Сборка функции (npm run build:function)"
  ( cd "$ROOT_DIR" && npm run build:function )
  [ -f "$FUNCTION_DIST/index.js" ] || die "после сборки нет $FUNCTION_DIST/index.js"
  build_env_args
  say "Новая версия функции $FUNCTION_NAME"
  yc serverless function version create \
    --function-name "$FUNCTION_NAME" \
    --runtime nodejs22 \
    --entrypoint index.handler \
    --memory 128MB \
    --execution-timeout 10s \
    --service-account-id "$sa_id" \
    --source-path "$FUNCTION_DIST" \
    "${ENV_ARGS[@]}" >/dev/null
  echo "Версия создана."
}
