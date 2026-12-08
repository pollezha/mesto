import { describe, expect, it } from 'vitest'
import {
  buildBreadcrumbStructuredData,
  buildCaseStructuredData,
  buildHomeStructuredData,
  serializeJsonLd,
} from '../../app/utils/structuredData'

const home = buildHomeStructuredData({
  origin: 'https://mesto.studio',
  name: 'МЕСТО',
  alternateNames: ['МЕСТО', 'MESTO'],
  url: 'https://mesto.studio',
  email: 'mailto:hello@mesto.studio',
  sameAs: ['https://t.me/x', 'https://t.me/x', ''],
  knowsAbout: ['Брендинг', 'Брендинг', 'Логотип'],
  lang: 'ru',
})

describe('structured data', () => {
  it('Organization и WebSite в одном @graph, связаны по @id', () => {
    const [org, site] = home['@graph'] as unknown as [
      Record<string, unknown>,
      Record<string, unknown>,
    ]
    expect(org['@id']).toBe('https://mesto.studio/#organization')
    expect(site['@id']).toBe('https://mesto.studio/#website')
    expect(org.alternateName).toEqual(['MESTO'])
    expect(org.email).toBe('hello@mesto.studio')
    expect(org.logo).toBe('https://mesto.studio/icon-512.png')
    expect(org.sameAs).toEqual(['https://t.me/x'])
    expect(org.knowsAbout).toEqual(['Брендинг', 'Логотип'])
    expect(site.publisher).toEqual({ '@id': org['@id'] })
    expect(site.inLanguage).toBe('ru')
  })

  it('пустые поля не выводятся', () => {
    const [org] = buildHomeStructuredData({
      origin: 'https://mesto.studio',
      name: 'MESTO',
      alternateNames: ['MESTO'],
      url: 'https://mesto.studio/en',
      email: '',
      sameAs: [],
      knowsAbout: [],
      lang: 'en',
    })['@graph'] as unknown as [Record<string, unknown>, Record<string, unknown>]
    expect(Object.keys(org)).toEqual(['@type', '@id', 'name', 'url', 'logo'])
  })

  it('CreativeWork ссылается на организацию', () => {
    const work = buildCaseStructuredData({
      homeUrl: 'https://mesto.studio/en',
      orgName: 'MESTO',
      name: 'Кейс',
      description: '',
      url: 'https://mesto.studio/cases/x',
      lang: 'ru',
    })
    expect(work.creator).toEqual({
      '@type': 'Organization',
      '@id': 'https://mesto.studio/en#organization',
      name: 'MESTO',
      url: 'https://mesto.studio/en',
    })
    expect('description' in work).toBe(false)
  })

  it('BreadcrumbList: порядок, position с 1, абсолютные адреса (RU)', () => {
    const data = buildBreadcrumbStructuredData([
      { name: 'МЕСТО', url: 'https://mesto.studio' },
      { name: 'Проекты', url: 'https://mesto.studio#projects' },
      { name: 'Кейс', url: 'https://mesto.studio/cases/pharmacy-rebranding' },
    ])
    expect(data['@type']).toBe('BreadcrumbList')
    expect(data.itemListElement.map((i) => i.position)).toEqual([1, 2, 3])
    expect(data.itemListElement.map((i) => i.name)).toEqual(['МЕСТО', 'Проекты', 'Кейс'])
    expect(data.itemListElement.every((i) => i.item.startsWith('https://'))).toBe(true)
  })

  it('BreadcrumbList: EN-адреса с префиксом /en', () => {
    const data = buildBreadcrumbStructuredData([
      { name: 'MESTO', url: 'https://mesto.studio/en' },
      { name: 'Services', url: 'https://mesto.studio/en/services' },
    ])
    expect(data.itemListElement[1]).toEqual({
      '@type': 'ListItem',
      position: 2,
      name: 'Services',
      item: 'https://mesto.studio/en/services',
    })
  })

  it('экранирует < в JSON', () => {
    const json = serializeJsonLd({ a: '</script><b>' })
    expect(json).not.toContain('<')
    expect(JSON.parse(json)).toEqual({ a: '</script><b>' })
  })
})
