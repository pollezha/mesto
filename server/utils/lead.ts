import { serverEnv } from './env'
import { formatLead, screenLead, sendMail, type LeadResult } from './lead-core'

// Логика /api/lead: «Инфраструктура» → «Обработчик формы /api/lead»; Р18, Р35, Р37, Р42, Р54, Р64.
// Н70 меняет Р18, Р35 и Р54: каналов больше нет, заявки уходят только на почту.
// Н94: проверки, формат письма и SMTP — в `lead-core.ts` (общие с функцией Yandex Cloud); здесь только сценарий
// «на сервере». Он остаётся рабочим до переключения формы на api.mesto.studio.
// Заявка нигде не сохраняется; в лог не попадают ни поля формы, ни IP, ни тексты ошибок.
export * from './lead-core'

export async function processLead(body: unknown, ip: string, isJson = true): Promise<LeadResult> {
  const screened = screenLead(body, ip, isJson)
  if ('status' in screened) return screened
  // Заявки только на почту: 200, если письмо ушло; 502, если не ушло или SMTP не настроен — решение владельца от 26.11.2026 (Н70)
  try {
    await sendMail(screened.lead, formatLead(screened.lead, serverEnv().consentVersion))
  } catch {
    console.error('[lead] smtp failed')
    return { status: 502 }
  }
  return { status: 200 }
}
