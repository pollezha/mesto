// Проверка входа в почту с настройками функции (cloud/.env.function). Пароль не печатается.
// Запуск из корня рабочей копии: node cloud/check-smtp.cjs
const fs = require('fs')
const path = require('path')
const nodemailer = require('nodemailer')

const file = path.join(__dirname, '.env.function')
const env = Object.fromEntries(
  fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)
const pass = env.SMTP_PASS || ''
console.log('SMTP_USER:', env.SMTP_USER || '(пусто)')
console.log(
  'Длина пароля:',
  pass.length,
  '(у пароля приложения Google — 16)',
  /\s/.test(pass) ? '— ЕСТЬ ПРОБЕЛЫ, уберите' : '',
)

nodemailer
  .createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT),
    secure: env.SMTP_SECURE === 'true',
    auth: { user: env.SMTP_USER, pass },
    connectionTimeout: 8000,
  })
  .verify()
  .then(() => console.log('Вход в почту: OK'))
  .catch((e) =>
    console.log(
      'Вход в почту: ОШИБКА',
      e.code || '',
      e.responseCode || '',
      String(e.response || e.message || '').slice(0, 160),
    ),
  )
