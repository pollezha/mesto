#!/usr/bin/env bash
# Н94: собрать функцию приёма заявок и выкатить новую версию. Запускать из любой папки: bash cloud/deploy-function.sh
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

need yc "установите Yandex Cloud CLI и выполните yc init (см. cloud/README.md)"
need node "нужен Node.js 22"
need npm "нужен Node.js 22"

SA_FN_ID="$(yc iam service-account get --name "$SA_FUNCTION" --format json | json_get id)"
[ -n "$SA_FN_ID" ] || die "сервисный аккаунт $SA_FUNCTION не найден: сначала bash cloud/setup.sh"
yc serverless function get --name "$FUNCTION_NAME" >/dev/null || die "функция $FUNCTION_NAME не найдена: сначала bash cloud/setup.sh"

deploy_function_version "$SA_FN_ID"
echo "Готово. Откат: yc serverless function version list --function-name $FUNCTION_NAME"
echo "и затем yc serverless function version set-tag --id <id старой версии> --tag '\$latest'"
