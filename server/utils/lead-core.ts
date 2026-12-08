import { lookup } from 'node:dns/promises'
import nodemailer from 'nodemailer'
import { serverEnv } from './env'

// Общая логика приёма заявки: «Инфраструктура» → «Обработчик формы /api/lead»; Р18, Р35, Р37, Р42, Р54, Р64.
// Н94: один код на два обработчика — Nitro (`server/api/lead.post.ts` через `lead.ts`) и функция
// Yandex Cloud (`cloud/lead-function/index.ts`). Здесь нет зависимостей от h3 и Nitro.
// Н70 меняет Р18, Р35 и Р54: каналов больше нет, заявки уходят только на почту.
// Здесь ничего не сохраняется; в лог не попадают ни поля формы, ни IP, ни тексты ошибок.

export const LEAD_MAX = { name: 100, contact: 100, message: 2000 } as const
// Н95 (владелец, 01.12.2026): 3 запроса / 10 минут с IP (было 10, Р37). 10 / 10 мин = 60 в час с одного IP —
// один бот исчерпал бы общий потолок SEND_CAP; 3 / 10 мин = не больше 18 отправок в час с IP.
export const RATE_LIMIT = { max: 3, windowMs: 10 * 60 * 1000 } as const
const MAIL_SUBJECT = 'Заявка с сайта mesto.studio'

export interface LeadInput {
  name: string
  contact: string
  message: string
  consent: boolean
  newsletter: boolean
  locale: 'ru' | 'en'
  page: string
}

export type LeadResult = { status: 200 } | { status: 415 | 422 | 429 | 502 }

// Общий потолок отправки на весь процесс — решение владельца от 26.11.2026 (Н73)
export const SEND_CAP = { max: 60, windowMs: 60 * 60 * 1000 } as const
const SWEEP_INTERVAL_MS = 60 * 1000

type ParsedIp = { v4: number[] } | { v6: number[] }

function parseV4(s: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s)
  if (!m) return null
  const o = m.slice(1).map(Number)
  return o.every((n) => n <= 255) ? o : null
}

// IPv6 → 8 хекстетов (разворачивает `::` и хвост с точечной записью IPv4); IPv4-mapped → IPv4.
function parseIp(raw: string): ParsedIp | null {
  const s = raw.trim().toLowerCase().split('%')[0]!
  const v4 = parseV4(s)
  if (v4) return { v4 }
  if (!s.includes(':') || s.split('::').length > 2) return null
  const toGroups = (part: string): number[] | null => {
    if (part === '') return []
    const out: number[] = []
    const items = part.split(':')
    for (const [i, item] of items.entries()) {
      if (i === items.length - 1 && item.includes('.')) {
        const t = parseV4(item)
        if (!t) return null
        out.push(t[0]! * 256 + t[1]!, t[2]! * 256 + t[3]!)
      } else if (/^[0-9a-f]{1,4}$/.test(item)) out.push(parseInt(item, 16))
      else return null
    }
    return out
  }
  const [headStr, tailStr] = s.split('::') as [string, string | undefined]
  const head = toGroups(headStr)
  const tail = tailStr === undefined ? [] : toGroups(tailStr)
  if (!head || !tail) return null
  let groups: number[]
  if (tailStr === undefined) groups = head
  else {
    const fill = 8 - head.length - tail.length
    if (fill < 1) return null
    groups = [...head, ...Array<number>(fill).fill(0), ...tail]
  }
  if (groups.length !== 8) return null
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    const [a, b] = [groups[6]!, groups[7]!]
    return { v4: [a >> 8, a & 255, b >> 8, b & 255] }
  }
  return { v6: groups }
}

// Ключ лимита — решение владельца от 26.11.2026 (Н73): IPv4 как есть, IPv6 — подсеть /64,
// ::ffff:a.b.c.d — как IPv4, нераспознанная строка — как есть.
export function rateLimitKey(ip: string): string {
  const p = parseIp(ip)
  if (!p) return ip
  if ('v4' in p) return p.v4.join('.')
  return `${p.v6
    .slice(0, 4)
    .map((g) => g.toString(16))
    .join(':')}::/64`
}

// Внутренний адрес клиента — решение владельца от 26.11.2026 (Н74)
export function isInternalIp(ip: string): boolean {
  if (ip.trim().toLowerCase() === 'unknown') return true
  const p = parseIp(ip)
  if (!p) return false
  if ('v4' in p) {
    const [a, b] = p.v4 as [number, number]
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    )
  }
  const g = p.v6
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true
  return (g[0]! & 0xfe00) === 0xfc00 || (g[0]! & 0xffc0) === 0xfe80
}

// Лимит по IP — в памяти процесса: на сервере IP живёт окно + до 1 минуты (Н88), в лог и на диск не попадает.
// В функции Yandex Cloud (Н94) экземпляр замораживается между вызовами и таймер не срабатывает: IP живёт до окна,
// которое проверяется при следующем вызове, или до уничтожения экземпляра; в хранилище и логи он не попадает.
// Устаревшие записи из Map удаляются не чаще раза в минуту — Н73.
const hits = new Map<string, number[]>()
let lastSweep = 0
let sweepTimer: ReturnType<typeof setInterval> | undefined
const sends: number[] = []
let internalWarned = false

// Сброс состояния для тестов (в том числе «один раз» из Н74).
export function resetRateLimit() {
  hits.clear()
  lastSweep = 0
  if (sweepTimer) clearInterval(sweepTimer)
  sweepTimer = undefined
  sends.length = 0
  internalWarned = false
}

function sweep(now: number) {
  for (const [key, list] of hits) {
    if (list.every((t) => now - t >= RATE_LIMIT.windowMs)) hits.delete(key)
  }
}

// Н88: IP не должен жить в памяти дольше окна лимита, даже если новых заявок нет —
// поэтому чистим по таймеру (один раз на процесс, unref — таймер не держит процесс).
// Итог на сервере: IP удаляется не позже чем через окно (10 мин) + SWEEP_INTERVAL_MS (1 мин) после последней заявки.
// В функции (Н94) этот срок не гарантируется: замороженный экземпляр таймер не запускает — см. комментарий выше.
function ensureSweepTimer() {
  if (sweepTimer) return
  sweepTimer = setInterval(() => {
    // lastSweep общий с takeRateLimit: полный проход не чаще раза в минуту (Н73)
    lastSweep = Date.now()
    sweep(lastSweep)
  }, SWEEP_INTERVAL_MS)
  sweepTimer.unref()
}

export function rateLimitSize() {
  return hits.size
}

// true — отправка в пределах потолка (скользящий час); false — потолок исчерпан (Н73).
export function takeSendSlot(now = Date.now()): boolean {
  while (sends.length && now - sends[0]! >= SEND_CAP.windowMs) sends.shift()
  if (sends.length >= SEND_CAP.max) return false
  sends.push(now)
  return true
}

// true — запрос принят в счёт лимита; false — лимит исчерпан (отклонённые запросы окно не продлевают).
export function takeRateLimit(rawIp: string, now = Date.now()): boolean {
  const ip = rateLimitKey(rawIp)
  if (now - lastSweep >= SWEEP_INTERVAL_MS) {
    lastSweep = now
    sweep(now)
  }
  ensureSweepTimer()
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT.windowMs)
  if (recent.length >= RATE_LIMIT.max) {
    hits.set(ip, recent)
    return false
  }
  recent.push(now)
  hits.set(ip, recent)
  return true
}

const isStr = (v: unknown): v is string => typeof v === 'string'

// Н95: в однострочных полях перевод строки склеивается в пробел — иначе в письме можно подделать строки
// («Имя: x\nКонтакт: …»). CR, LF, VT, FF, NEL, U+2028, U+2029; серия подряд — один пробел.
const oneLine = (s: string) => s.replace(/[\n\r\v\f\u0085\u2028\u2029]+/g, ' ')

// null — данные не прошли проверку (422). Формат контакта не проверяется (Р34).
export function validateLead(body: unknown): LeadInput | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  if (!isStr(b.name) || !isStr(b.contact)) return null
  const message = b.message === undefined || b.message === null ? '' : b.message
  if (!isStr(message)) return null
  if (b.locale !== 'ru' && b.locale !== 'en') return null
  if (b.name.trim() === '' || b.name.length > LEAD_MAX.name) return null
  if (b.contact.trim() === '' || b.contact.length > LEAD_MAX.contact) return null
  if (message.length > LEAD_MAX.message) return null
  // Только JSON: булевы значения — только boolean true, строки не принимаются.
  const flag = (v: unknown) => v === true
  const consent = flag(b.consent)
  // Н80 — владелец 27.11.2026: согласие обязательно и на EN (без consent: true — 422).
  if (!consent) return null
  return {
    // длины проверены выше по тому, что прислал посетитель
    name: oneLine(b.name),
    contact: oneLine(b.contact),
    message,
    consent,
    // Рассылки на EN нет (ТЗ «Форма»): пришедший newsletter игнорируется
    newsletter: b.locale === 'ru' && flag(b.newsletter),
    locale: b.locale,
    page: isStr(b.page) && b.page.startsWith('/') ? oneLine(b.page.slice(0, 200)) : '—',
  }
}

// Р54: строки по «Инфраструктуре», простой текст, пользовательский текст как есть,
// кроме переводов строк в name, contact и page — они склеены в пробел (Н95, validateLead).
// Н88/Н102: consentVersion — дата редакции согласия (CONSENT_VERSION, «ДД.ММ.ГГГГ») как есть; пусто — строка без неё.
export function formatLead(lead: LeadInput, consentVersion = ''): string {
  const lines = [
    'Новая заявка с mesto.studio',
    `Имя: ${lead.name}`,
    `Контакт: ${lead.contact}`,
    `Сообщение: ${lead.message.trim() === '' ? '—' : lead.message}`,
    // TODO(question): new Н88 — отступление от Р54: строка-доказательство согласия (ч. 3 ст. 9 152-ФЗ);
    // согласие обязательно (без него 422), поэтому всегда «да».
    `Согласие на обработку персональных данных: да${consentVersion.trim() === '' ? '' : ` (редакция от ${consentVersion.trim()})`}`,
  ]
  if (lead.locale === 'ru') lines.push(`Рассылка: ${lead.newsletter ? 'да' : 'нет'}`)
  lines.push(`Язык: ${lead.locale.toUpperCase()}`, `Страница: ${lead.page}`)
  return lines.join('\n')
}

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/

// TODO(question): new Н111 — отступление от Р54 («письмо — простой текст»): к тексту добавлена HTML-версия
// (multipart/alternative), текст остаётся запасным и не меняется. Владелец 08.12.2026: «делай».
// Вёрстка письма: только таблицы и инлайн-стили, без внешних файлов (картинок, шрифтов, CSS по ссылке):
// в письме персональные данные, внешний запрос сообщил бы стороннему серверу о прочтении (Р18, Р42).
// Цвета — из app/assets/tokens.css (переменные в почте не работают, значения прописаны, рядом имя токена).
// Фон у карточки и цвет текста у каждого блока заданы явно — почтовые клиенты с тёмной темой не опираются на белый.
const MAIL_FONT = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
const MAIL_BLUE = '#2848ff' // --color-blue-500
const MAIL_BLACK = '#202020' // --color-black
const MAIL_GRAY = '#737373' // --color-gray-700
const MAIL_LINE = '#e8e8e8' // --color-gray-200
const MAIL_CARD = '#ffffff' // --color-extra-white
const MAIL_PAGE = '#fdfdfd' // --color-white
// Типографика и отступы — числовые значения токенов app/assets/tokens.css ступени 768 (CSS-переменные в почте не работают;
// ступень 768 выбрана за размер, подходящий письму). Веса: --fw-regular 400 и --fw-medium 500, других нет.
// Н111: вид письма ждёт ответа дизайнера, кегли подобраны по токенам сайта.
const MAIL_FS_TITLE = '24px' // --fs-h5
const MAIL_LH_TITLE = '28px' // --lh-h5
const MAIL_FS_BRAND = '18px' // --fs-caption-1
const MAIL_LH_BRAND = '22px' // --lh-caption-1
const MAIL_FS_VALUE = '18px' // --fs-txt-3
const MAIL_LH_VALUE = '22px' // --lh-txt-3
const MAIL_FS_LABEL = '16px' // --fs-txt-4
const MAIL_LH_LABEL = '20px' // --lh-txt-4
const MAIL_FW_REGULAR = 400 // --fw-regular
const MAIL_FW_MEDIUM = 500 // --fw-medium
const MAIL_SP_8 = '5px' // --space-8
const MAIL_SP_20 = '12px' // --space-20
const MAIL_SP_24 = '14px' // --space-24
const MAIL_SP_40 = '24px' // --space-40
const MAIL_RADIUS = '12px' // --radius-12
// Н111: ширина карточки 600 px — решение Н111, а не макет (в Figma письма нет)
const MAIL_CARD_WIDTH = 600

// Экранирование значений посетителя: имя, контакт, сообщение, страница не должны давать HTML в письме.
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Состав и порядок полей — как в formatLead (Р54, Н88). Тексты служебные, письмо всегда по-русски, в словари не идут.
export function formatLeadHtml(lead: LeadInput, consentVersion = ''): string {
  const version = consentVersion.trim()
  const contact = lead.contact.trim()
  // mailto: только для значения, похожего на e-mail; телеграм и телефоны не угадываем
  const contactHtml = EMAIL_RE.test(contact)
    ? `<a href="mailto:${escapeHtml(contact)}" style="color:${MAIL_BLUE};text-decoration:underline;">${escapeHtml(lead.contact)}</a>`
    : escapeHtml(lead.contact)
  const messageHtml =
    lead.message.trim() === '' ? '—' : escapeHtml(lead.message).replace(/\r\n|\r|\n/g, '<br>')
  const rows: [string, string][] = [
    ['Имя', escapeHtml(lead.name)],
    ['Контакт', contactHtml],
    ['Сообщение', messageHtml],
    [
      'Согласие на обработку персональных данных',
      `да${version === '' ? '' : ` (редакция от ${escapeHtml(version)})`}`,
    ],
  ]
  if (lead.locale === 'ru') rows.push(['Рассылка', lead.newsletter ? 'да' : 'нет'])
  rows.push(['Язык', lead.locale.toUpperCase()], ['Страница', escapeHtml(lead.page)])
  const rowsHtml = rows
    .map(
      ([label, value], i) =>
        `<tr><td style="padding:${MAIL_SP_20} ${MAIL_SP_40};${i === 0 ? '' : `border-top:1px solid ${MAIL_LINE};`}background-color:${MAIL_CARD};">` +
        `<div style="font-family:${MAIL_FONT};font-size:${MAIL_FS_LABEL};line-height:${MAIL_LH_LABEL};font-weight:${MAIL_FW_REGULAR};color:${MAIL_GRAY};">${label}</div>` +
        `<div style="font-family:${MAIL_FONT};font-size:${MAIL_FS_VALUE};line-height:${MAIL_LH_VALUE};font-weight:${MAIL_FW_REGULAR};color:${MAIL_BLACK};word-break:break-word;">${value}</div>` +
        `</td></tr>`,
    )
    .join('')
  return (
    `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><title>Новая заявка с mesto.studio</title></head>` +
    `<body style="margin:0;padding:0;background-color:${MAIL_PAGE};">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${MAIL_PAGE};">` +
    `<tr><td align="center" style="padding:${MAIL_SP_40} ${MAIL_SP_20};background-color:${MAIL_PAGE};">` +
    // карточка по центру, скругление --radius-12; ширина — Н111
    `<table role="presentation" width="${MAIL_CARD_WIDTH}" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${MAIL_CARD_WIDTH}px;background-color:${MAIL_CARD};border:1px solid ${MAIL_LINE};border-radius:${MAIL_RADIUS};border-collapse:separate;overflow:hidden;">` +
    `<tr><td style="padding:${MAIL_SP_40} ${MAIL_SP_40} ${MAIL_SP_8};background-color:${MAIL_CARD};">` +
    `<div style="font-family:${MAIL_FONT};font-size:${MAIL_FS_BRAND};line-height:${MAIL_LH_BRAND};font-weight:${MAIL_FW_MEDIUM};color:${MAIL_BLUE};">МЕСТО</div>` +
    `<div style="padding-top:${MAIL_SP_20};font-family:${MAIL_FONT};font-size:${MAIL_FS_TITLE};line-height:${MAIL_LH_TITLE};font-weight:${MAIL_FW_MEDIUM};color:${MAIL_BLACK};">Новая заявка с mesto.studio</div>` +
    `</td></tr>` +
    `<tr><td style="padding:${MAIL_SP_24} 0 0;background-color:${MAIL_CARD};">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rowsHtml}</table>` +
    `</td></tr></table></td></tr></table></body></html>`
  )
}

// dns.lookup сам тайм-аута не имеет — ограничиваем тем же сроком, что и SMTP-соединение.
async function lookupWithTimeout(host: string, family: number, timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('dns timeout')), timeoutMs)
  })
  try {
    return await Promise.race([lookup(host, { family }), timeout])
  } finally {
    clearTimeout(timer)
  }
}

// Н94: повтор только при сетевой ошибке или тайм-аутe. Ошибка авторизации (EAUTH) и ответ 5xx — не повторяются:
// повтор не поможет и лишь добавит нагрузку. Всё прочее (например «not configured») тоже без повтора.
const RETRY_CODES = new Set([
  'ETIMEDOUT',
  'ECONNECTION',
  'ESOCKET',
  'ECONNRESET',
  'ECONNREFUSED',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EDNS',
])

function isRetryable(err: unknown): boolean {
  const e = err as { code?: unknown; responseCode?: unknown; message?: unknown } | null
  if (!e || typeof e !== 'object') return false
  if (e.code === 'EAUTH') return false
  if (typeof e.responseCode === 'number' && e.responseCode >= 500) return false
  return (typeof e.code === 'string' && RETRY_CODES.has(e.code)) || e.message === 'dns timeout'
}

export async function sendMail(lead: LeadInput, text: string): Promise<void> {
  const env = serverEnv()
  if (!env.smtpHost || !env.mailFrom || !env.mailTo) throw new Error('not configured')
  const secure = env.smtpSecure === 'true' || env.smtpSecure === '1'
  const timeout = env.smtpTimeoutMs
  const contact = lead.contact.trim()
  // Н94: Gmail из облака иногда принимает соединение медленно (1 из 3 висит до тайм-аута). SMTP_TIMEOUT_MS
  // и SMTP_RETRIES задаются переменными; по умолчанию (8000 мс, 0 повторов) поведение прежнее.
  // Каждая попытка — новое соединение. В лог — только фиксированная строка, без текста ошибки и данных.
  for (let attempt = 0; ; attempt++) {
    try {
      // TODO(question): new Н84 — хостинг закрывает исходящие 25/465/587 по IPv4; SMTP_FAMILY=6 шлёт по IPv6.
      // У nodemailer 10 штатной опции семейства нет: он резолвит A и AAAA вместе и подключается сначала
      // по IPv6, потом по IPv4 (если у контейнера есть IPv6-интерфейс). SMTP_FAMILY делает выбор
      // предсказуемым и не зависящим от этой логики: адрес резолвим сами, имя для проверки сертификата
      // (SNI) остаётся SMTP_HOST. Ошибка или тайм-аут резолва уходят в общий catch: 502 и «[lead] smtp failed».
      let host = env.smtpHost
      let tls: { servername: string } | undefined
      if (env.smtpFamily) {
        host = (await lookupWithTimeout(env.smtpHost, env.smtpFamily, timeout)).address
        tls = { servername: env.smtpHost }
      }
      // SMTP-клиент nodemailer — решение владельца от 23.11.2026 (Н44)
      const transport = nodemailer.createTransport({
        host,
        ...(tls ? { tls } : {}),
        port: Number(env.smtpPort) || (secure ? 465 : 587),
        secure,
        auth: env.smtpUser ? { user: env.smtpUser, pass: env.smtpPass } : undefined,
        connectionTimeout: timeout,
        greetingTimeout: timeout,
        socketTimeout: timeout,
      })
      await transport.sendMail({
        from: env.mailFrom,
        to: env.mailTo,
        subject: MAIL_SUBJECT,
        text,
        // text остаётся запасным (Р54): со вторым телом nodemailer собирает multipart/alternative
        // Внимание (Н88/Н102): текст получил consentVersion от вызывающего (serverEnv().consentVersion), а HTML берёт то же
        // значение здесь же из serverEnv(). Если вызывающий передаст в formatLead другую редакцию, строка согласия
        // в тексте и в HTML одного письма разойдётся — а это юридически значимая строка. Менять вместе.
        html: formatLeadHtml(lead, env.consentVersion),
        ...(EMAIL_RE.test(contact) ? { replyTo: contact } : {}),
      })
      return
    } catch (err) {
      if (attempt >= env.smtpRetries || !isRetryable(err)) throw err
      console.warn('[lead] smtp retry')
    }
  }
}

// Проверки до отправки: лимит → тип → ловушка → валидация → потолок писем. Порядок: считаются все запросы (Р37).
// Запрос не в JSON — 415; считается в лимит (до проверки типа), чтобы нельзя было перебирать бесплатно.
// `lead` — заявка прошла всё и её можно сохранять/отправлять; `status` — готовый ответ (в том числе 200 для ловушки).
export type ScreenResult = { status: 200 | 415 | 422 | 429 } | { lead: LeadInput }

// Подсчёт запроса в лимите Р37 (с предупреждением Н74). false — лимит исчерпан.
// Функция Yandex Cloud вызывает его до проверки Origin, чтобы считались все POST (Н94), и передаёт counted = true.
export function countRequest(ip: string): boolean {
  // Н74: один раз за жизнь процесса, без IP и данных формы (Р18, Р42)
  if (!internalWarned && isInternalIp(ip)) {
    internalWarned = true
    console.warn('[lead] client ip is internal — check proxy / X-Real-IP (Н74)')
  }
  return takeRateLimit(ip)
}

export function screenLead(
  body: unknown,
  ip: string,
  isJson = true,
  counted = false,
): ScreenResult {
  if (!counted && !countRequest(ip)) return { status: 429 }
  if (!isJson) return { status: 415 }

  const trap =
    body && typeof body === 'object' ? (body as Record<string, unknown>).website : undefined
  if (trap !== undefined && trap !== null && trap !== '' && String(trap).trim() !== '') {
    return { status: 200 } // ловушка: бот получает «успех», ничего не уходит
  }

  const lead = validateLead(body)
  if (!lead) return { status: 422 }

  // Общий потолок отправки (Н73): сверх него письмо не уходит
  if (!takeSendSlot()) return { status: 429 }
  return { lead }
}
