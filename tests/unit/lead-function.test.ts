import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Функция Yandex Cloud — Н94: cloud/lead-function/index.ts. Сеть (Object Storage) и SMTP — моки.
const sendMail = vi.fn()
const createTransport = vi.fn((_opts: Record<string, unknown>) => ({ sendMail }))
vi.mock('nodemailer', () => ({ default: { createTransport } }))

const { handler, buildKey } = await import('../../cloud/lead-function/index')
const { resetRateLimit, RATE_LIMIT } = await import('../../server/utils/lead-core')

const ENV: Record<string, string> = {
  SMTP_HOST: 'smtp.test',
  SMTP_PORT: '465',
  SMTP_USER: 'u',
  SMTP_PASS: 'p',
  SMTP_SECURE: 'true',
  MAIL_FROM: 'site@mesto.test',
  MAIL_TO: 'hello@mesto.test',
  LEAD_BUCKET: 'mesto-leads',
  CONSENT_VERSION: '01.12.2026',
}
const ENV_KEYS = [...Object.keys(ENV), 'ALLOWED_ORIGIN']

const valid = {
  name: 'Анна',
  contact: 'anna@example.com',
  message: 'Нужен ребрендинг',
  consent: true,
  newsletter: true,
  locale: 'ru',
  page: '/services',
  website: '',
}
const IP = '203.0.113.7'

function ev(over: Record<string, unknown> = {}, body: unknown = valid) {
  return {
    httpMethod: 'POST',
    headers: { Origin: 'https://mesto.studio', 'Content-Type': 'application/json' },
    requestContext: { identity: { sourceIp: IP } },
    body: JSON.stringify(body),
    isBase64Encoded: false,
    ...over,
  }
}
const ctx = { token: { access_token: 'iam-token' } }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fetchMock: any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let errSpy: any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let logSpy: any

beforeEach(() => {
  resetRateLimit()
  for (const k of ENV_KEYS) Reflect.deleteProperty(process.env, k)
  Object.assign(process.env, ENV)
  sendMail.mockReset().mockResolvedValue({})
  createTransport.mockClear()
  fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 })
  vi.stubGlobal('fetch', fetchMock)
  errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetRateLimit()
})

describe('cloud/lead-function: origin', () => {
  it('чужой Origin — 403 и расходует лимит (Н94): после RATE_LIMIT.max запросов — 429, в том числе для своего Origin', async () => {
    for (let i = 0; i < RATE_LIMIT.max; i++) {
      const r = await handler(ev({ headers: { Origin: 'https://evil.test' } }), ctx)
      expect(r.statusCode).toBe(403)
    }
    expect((await handler(ev({ headers: { Origin: 'https://evil.test' } }), ctx)).statusCode).toBe(
      429,
    )
    expect((await handler(ev(), ctx)).statusCode).toBe(429)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('нет Origin — 403; заголовок читается без учёта регистра', async () => {
    const none = { headers: { 'content-type': 'application/json' } }
    expect((await handler(ev(none), ctx)).statusCode).toBe(403)
    const lower = { origin: 'https://mesto.studio', 'content-type': 'application/json' }
    expect((await handler(ev({ headers: lower }), ctx)).statusCode).toBe(200)
  })

  it('ALLOWED_ORIGIN расширяет список разрешённых Origin', async () => {
    const local = {
      headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
    }
    expect((await handler(ev(local), ctx)).statusCode).toBe(403)
    process.env.ALLOWED_ORIGIN = 'https://mesto.studio, http://localhost:3000'
    expect((await handler(ev(local), ctx)).statusCode).toBe(200)
    expect((await handler(ev(), ctx)).statusCode).toBe(200)
  })
})

describe('cloud/lead-function: проверки', () => {
  it('не JSON — 415', async () => {
    const r = await handler(
      ev({ headers: { Origin: 'https://mesto.studio', 'Content-Type': 'text/plain' } }),
      ctx,
    )
    expect(r.statusCode).toBe(415)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('невалидное и нечитаемый JSON — 422', async () => {
    expect((await handler(ev({}, { ...valid, name: '' }), ctx)).statusCode).toBe(422)
    expect((await handler(ev({}, { ...valid, consent: false }), ctx)).statusCode).toBe(422)
    expect((await handler(ev({ body: '{oops' }), ctx)).statusCode).toBe(422)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('ловушка website — 200 без записи и письма', async () => {
    const r = await handler(ev({}, { ...valid, website: 'http://spam' }), ctx)
    expect(r.statusCode).toBe(200)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('тело в base64 разбирается', async () => {
    const body = Buffer.from(JSON.stringify(valid), 'utf8').toString('base64')
    expect((await handler(ev({ body, isBase64Encoded: true }), ctx)).statusCode).toBe(200)
  })

  it('лимит Р37 (Н95: 3 за 10 минут): заявка сверх RATE_LIMIT.max с одного IP — 429; другой IP не затронут', async () => {
    for (let i = 0; i < RATE_LIMIT.max; i++) {
      expect((await handler(ev(), ctx)).statusCode).toBe(200)
    }
    expect((await handler(ev(), ctx)).statusCode).toBe(429)
    const other = { requestContext: { identity: { sourceIp: '198.51.100.9' } } }
    expect((await handler(ev(other), ctx)).statusCode).toBe(200)
  })

  it('IPv6 считается по /64', async () => {
    const v6 = (n: number) => ({
      requestContext: { identity: { sourceIp: `2001:db8:1:2::${n}` } },
    })
    for (let i = 0; i < RATE_LIMIT.max; i++) await handler(ev(v6(i + 1)), ctx)
    expect((await handler(ev(v6(99)), ctx)).statusCode).toBe(429)
  })
})

describe('cloud/lead-function: запись и письмо', () => {
  it('успех: PUT в Object Storage с IAM-токеном, без IP, затем письмо', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T10:20:30.123Z'))
    try {
      const r = await handler(ev(), ctx)
      expect(r.statusCode).toBe(200)
      expect(JSON.parse(r.body)).toEqual({ ok: true })
    } finally {
      vi.useRealTimers()
    }
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toMatch(
      /^https:\/\/storage\.yandexcloud\.net\/mesto-leads\/leads\/2026\/12\/2026-12-01T10-20-30\.123Z-[0-9a-f-]{36}\.json$/,
    )
    expect(init.method).toBe('PUT')
    expect(init.headers.Authorization).toBe('Bearer iam-token')
    expect(JSON.parse(init.body)).toEqual({
      name: 'Анна',
      contact: 'anna@example.com',
      message: 'Нужен ребрендинг',
      consent: true,
      newsletter: true,
      locale: 'ru',
      page: '/services',
      receivedAt: '2026-12-01T10:20:30.123Z',
      consentVersion: '01.12.2026',
    })
    expect(init.body).not.toContain(IP)
    expect(init.body).not.toContain('website')
    expect(sendMail).toHaveBeenCalledOnce()
    const mail = sendMail.mock.calls[0]![0]
    expect(mail.to).toBe('hello@mesto.test')
    expect(mail.text).toContain('Имя: Анна')
    expect(mail.text).toContain(
      'Согласие на обработку персональных данных: да (редакция от 01.12.2026)',
    )
    expect(mail.text).not.toContain(IP)
    // Н111: HTML-версия идёт вместе с текстом, редакция согласия в обеих
    expect(mail.html).toContain('<table')
    expect(mail.html).toContain('(редакция от 01.12.2026)')
    expect(mail.html).not.toContain(IP)
    expect(errSpy).not.toHaveBeenCalled()
  })

  it('переводы строк в name, contact и page склеиваются и в записи, и в письме; в message остаются (Н95)', async () => {
    const nlr = 'x\r\n\u2028\u2029y'
    await handler(
      ev({}, { ...valid, name: nlr, contact: 'a@b.c\n\nz', message: 'a\r\nb\nc', page: '/p\nq' }),
      ctx,
    )
    const stored = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(stored).toMatchObject({ name: 'x y', contact: 'a@b.c z', page: '/p q' })
    expect(stored.message).toBe('a\r\nb\nc')
    expect(sendMail.mock.calls[0]![0].text).toContain('Имя: x y\nКонтакт: a@b.c z')
  })

  it('EN: newsletter не сохраняется как true', async () => {
    await handler(ev({}, { ...valid, locale: 'en', newsletter: true }), ctx)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      locale: 'en',
      newsletter: false,
    })
  })

  it('CONSENT_VERSION пуст — consentVersion пустая строка', async () => {
    delete process.env.CONSENT_VERSION
    await handler(ev(), ctx)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).consentVersion).toBe('')
    expect(sendMail.mock.calls[0]![0].text).toContain('персональных данных: да\n')
    expect(sendMail.mock.calls[0]![0].text).not.toContain('редакция')
  })

  it('хранилище ответило ошибкой — 502, письмо не шлём', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403 })
    expect((await handler(ev(), ctx)).statusCode).toBe(502)
    expect(sendMail).not.toHaveBeenCalled()
    expect(errSpy).toHaveBeenCalledWith('[lead] storage failed')
  })

  it('хранилище недоступно (сеть) — 502, письмо не шлём', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNRESET'))
    expect((await handler(ev(), ctx)).statusCode).toBe(502)
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('нет токена или бакета — 502, письмо не шлём', async () => {
    expect((await handler(ev(), {})).statusCode).toBe(502)
    delete process.env.LEAD_BUCKET
    expect((await handler(ev(), ctx)).statusCode).toBe(502)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('письмо не ушло — 502 (Н70), объект уже записан', async () => {
    sendMail.mockRejectedValue(new Error('smtp down'))
    expect((await handler(ev(), ctx)).statusCode).toBe(502)
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(errSpy).toHaveBeenCalledWith('[lead] smtp failed')
  })

  it('в логах нет персональных данных и IP', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Анна anna@example.com'))
    await handler(ev(), ctx)
    sendMail.mockRejectedValueOnce(new Error('anna@example.com'))
    await handler(ev(), ctx)
    const logged = JSON.stringify([...errSpy.mock.calls, ...logSpy.mock.calls])
    for (const s of ['Анна', 'anna@example.com', 'Нужен ребрендинг', IP]) {
      expect(logged).not.toContain(s)
    }
  })
})

describe('cloud/lead-function: ключ объекта', () => {
  it('leads/YYYY/MM/<ISO>-<id>.json без двоеточий', () => {
    expect(buildKey(new Date('2027-01-05T03:04:05.006Z'), 'abc')).toBe(
      'leads/2027/01/2027-01-05T03-04-05.006Z-abc.json',
    )
  })
})
