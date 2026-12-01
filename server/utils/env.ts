// Серверные переменные из «Инфраструктуры» → «Переменные окружения» (имена как в docs, Н1).
// Читаются из process.env при каждом вызове, а не при сборке: образ собирается в CI без секретов,
// значения приходят из .env на сервере через docker compose.
function positiveInt(raw: string | undefined, fallback: number, allowZero = false): number {
  const n = Number(raw)
  return Number.isInteger(n) && (allowZero ? n >= 0 : n > 0) ? n : fallback
}

export function serverEnv() {
  const env = process.env
  return {
    smtpHost: env.SMTP_HOST ?? '',
    smtpPort: env.SMTP_PORT ?? '',
    smtpUser: env.SMTP_USER ?? '',
    smtpPass: env.SMTP_PASS ?? '',
    smtpSecure: env.SMTP_SECURE ?? '',
    // Н84: '6' / '4' — ходить на SMTP только по этому семейству адресов; всё остальное = пусто
    smtpFamily: env.SMTP_FAMILY === '6' ? 6 : env.SMTP_FAMILY === '4' ? 4 : null,
    // Н94: тайм-аут SMTP (мс, по умолчанию 8000) и число повторов при сетевой ошибке (по умолчанию 0, максимум 3)
    smtpTimeoutMs: positiveInt(env.SMTP_TIMEOUT_MS, 8000),
    smtpRetries: Math.min(positiveInt(env.SMTP_RETRIES, 0, true), 3),
    mailFrom: env.MAIL_FROM ?? '',
    mailTo: env.MAIL_TO ?? '',
    // Н94: только для функции Yandex Cloud (cloud/lead-function); на сервере с Nitro не используются
    leadBucket: env.LEAD_BUCKET ?? '',
    allowedOrigin: env.ALLOWED_ORIGIN ?? '',
    consentVersion: env.CONSENT_VERSION ?? '',
  }
}
