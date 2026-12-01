import { randomUUID } from 'node:crypto'
import { serverEnv } from '../../server/utils/env'
import {
  countRequest,
  formatLead,
  screenLead,
  sendMail,
  type LeadInput,
} from '../../server/utils/lead-core'

// Приём заявки в Yandex Cloud — решение владельца от 01.12.2026 (Н94).
// Схема: браузер → API Gateway https://api.mesto.studio/lead (CORS делает шлюз) → эта функция (Node.js 22)
//   → (1) JSON-объект в бакете Object Storage (основная запись, РФ) → (2) письмо на MAIL_TO через SMTP.
// Проверки, формат письма и SMTP — общий код с /api/lead: server/utils/lead-core.ts (Р18, Р35, Р37, Р54, Р64; Н70, Н73, Н88).
// Коды как у /api/lead: 200 / 415 / 422 / 429 / 502; Origin не из списка — 403.
// Р42 (заявки не хранятся) меняется Н94: заявка хранится в РФ, срок — правило жизненного цикла бакета (devops).
// В лог не попадают ни поля формы, ни IP, ни тексты ошибок — только коды вида `[lead] storage failed`.

const STORAGE_URL = 'https://storage.yandexcloud.net'
const STORAGE_TIMEOUT_MS = 8000
const DEFAULT_ORIGIN = 'https://mesto.studio'

export interface CloudEvent {
  httpMethod?: string
  headers?: Record<string, string | string[] | undefined>
  requestContext?: { identity?: { sourceIp?: string } }
  body?: string
  isBase64Encoded?: boolean
}

// context.token — IAM-токен сервисного аккаунта, привязанного к функции (появляется, если аккаунт назначен)
export interface CloudContext {
  token?: { access_token?: string }
}

export interface CloudResponse {
  statusCode: number
  headers: Record<string, string>
  body: string
}

function respond(statusCode: number): CloudResponse {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    body: JSON.stringify({ ok: statusCode === 200 }),
  }
}

function header(event: CloudEvent, name: string): string {
  const h = event.headers ?? {}
  const key = Object.keys(h).find((k) => k.toLowerCase() === name)
  const v = key ? h[key] : undefined
  return (Array.isArray(v) ? v[0] : v) ?? ''
}

// ALLOWED_ORIGIN — список через запятую; пусто = только https://mesto.studio.
function allowedOrigins(): string[] {
  const list = serverEnv()
    .allowedOrigin.split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return list.length ? list : [DEFAULT_ORIGIN]
}

function parseBody(event: CloudEvent): unknown {
  if (typeof event.body !== 'string') return undefined
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body
    return JSON.parse(raw) as unknown
  } catch {
    return undefined // как в Nitro: нечитаемый JSON → 422
  }
}

// Содержимое объекта — Н94: поля заявки + служебные; IP не сохраняется (Р18, Р42).
export function buildRecord(lead: LeadInput, receivedAt: Date, consentVersion: string) {
  return {
    name: lead.name,
    contact: lead.contact,
    message: lead.message,
    consent: true,
    newsletter: lead.newsletter,
    locale: lead.locale,
    page: lead.page,
    receivedAt: receivedAt.toISOString(),
    // Дата редакции согласия «ДД.ММ.ГГГГ» из CONSENT_VERSION (Н88, Н102); пусто — без неё
    consentVersion,
  }
}

// leads/YYYY/MM/<ISO-время>-<uuid>.json; двоеточия в времени заменены на «-» (безопасно для URL и путей)
export function buildKey(receivedAt: Date, id: string): string {
  const iso = receivedAt.toISOString()
  return `leads/${iso.slice(0, 4)}/${iso.slice(5, 7)}/${iso.replace(/:/g, '-')}-${id}.json`
}

// PUT без SDK: IAM-токен сервисного аккаунта в `Authorization: Bearer` (подтверждено документацией):
// https://yandex.cloud/ru/docs/storage/api-ref/authentication — «Аутентификация с помощью IAM-токена».
// Токен функция получает в context.token.access_token; права ему дают ACL бакета (запись)
// и политика бакета: только s3:PutObject на leads/* (Н94, cloud/setup.sh).
async function putLead(
  token: string,
  bucket: string,
  key: string,
  record: ReturnType<typeof buildRecord>,
): Promise<void> {
  if (!token || !bucket) throw new Error('not configured')
  const path = key.split('/').map(encodeURIComponent).join('/')
  const res = await fetch(`${STORAGE_URL}/${encodeURIComponent(bucket)}/${path}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify(record),
    signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error('storage status')
}

export const handler = async (
  event: CloudEvent,
  context: CloudContext = {},
): Promise<CloudResponse> => {
  // Н94: лимит Р37 по IP — только в памяти экземпляра функции, best-effort: несколько экземпляров и холодные
  // старты счётчик обнуляют; в API Gateway ограничение частоты упразднено. Потолок писем Н73 (60 в час)
  // в функции тоже считается на экземпляр, а не на всю функцию.
  // Считаются все POST, в том числе с чужим Origin («Инфраструктура» → «Обработчик формы» п. 3): 429 раньше 403.
  // TODO(question): new Н94 — лимит и потолок писем не точные; при необходимости перенести в общее хранилище.
  const ip = event.requestContext?.identity?.sourceIp ?? 'unknown'
  if (!countRequest(ip)) return respond(429)
  // Origin не из списка — 403
  if (!allowedOrigins().includes(header(event, 'origin'))) return respond(403)

  const isJson =
    header(event, 'content-type').split(';')[0]!.trim().toLowerCase() === 'application/json'
  const screened = screenLead(isJson ? parseBody(event) : undefined, ip, isJson, true)
  if ('status' in screened) return respond(screened.status)
  const { lead } = screened

  // 1) основная запись; не удалась — письмо не шлём
  const receivedAt = new Date()
  try {
    await putLead(
      context.token?.access_token ?? '',
      serverEnv().leadBucket,
      buildKey(receivedAt, randomUUID()),
      buildRecord(lead, receivedAt, serverEnv().consentVersion),
    )
  } catch {
    console.error('[lead] storage failed')
    return respond(502)
  }

  // 2) письмо. 200 — только когда оно ушло (Н70); при сбое объект в бакете остаётся,
  // повторная отправка создаёт дубль объекта — допустимо, Н94
  try {
    await sendMail(lead, formatLead(lead, serverEnv().consentVersion))
  } catch {
    console.error('[lead] smtp failed')
    return respond(502)
  }
  return respond(200)
}
