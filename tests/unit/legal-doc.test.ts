import { describe, expect, it } from 'vitest'
import { normalizeLegalSections, type RawLegalSection } from '../../app/utils/legal-doc'

// Сервер отдаёт строки, клиент — скомпилированные сообщения (функции); результат должен совпадать.
const plain: RawLegalSection[] = [
  {
    heading: '1. Раздел',
    blocks: [
      { type: 'p', text: 'Абзац' },
      { type: 'ul', items: ['а', 'б'] },
      { type: 'ol', items: ['в'], start: 3 },
    ],
  },
  { blocks: [{ type: 'ol', items: ['г'] }] },
]
const compile = (v: unknown): unknown => {
  if (typeof v === 'string') return Object.assign(() => v, { source: v })
  if (Array.isArray(v)) return v.map(compile)
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, compile(x)]))
  return v
}
const str = (v: unknown) =>
  typeof v === 'function' ? (v as unknown as { source: string }).source : String(v)

describe('normalizeLegalSections', () => {
  const expected = [
    {
      heading: '1. Раздел',
      blocks: [
        { type: 'p', text: 'Абзац' },
        { type: 'ul', items: ['а', 'б'] },
        { type: 'ol', items: ['в'], start: 3 },
      ],
    },
    { blocks: [{ type: 'ol', items: ['г'] }] },
  ]
  it('строки', () => expect(normalizeLegalSections(plain, str)).toEqual(expected))
  it('скомпилированные сообщения', () =>
    expect(normalizeLegalSections(compile(plain) as RawLegalSection[], str)).toEqual(expected))
})
