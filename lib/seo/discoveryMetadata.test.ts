import robots from '@/app/robots'
import sitemap from '@/app/sitemap'
import { getPublicDoc, publicDocSlugs } from '@/content/public-docs'
import { deckAudiences, getProductDeck } from '@/content/public-docs/decks'

import { discoveryRobots, discoverySitemap, docsAlternates, docsDiscoveryHost } from './discoveryMetadata'
import { publicPageMayBeIndexed } from './publicPageMetadata'

let mockHeaders = new Map<string, string>()
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({ get: (name: string) => mockHeaders.get(name) ?? null })),
}))

describe('public discovery host separation', () => {
  it('uses actual public source manifests and returns distinct host-local metadata under Railway', async () => {
    mockHeaders = new Map([
      ['host', 'localhost:3000'],
      ['x-forwarded-host', 'docs.dzvin.co'],
    ])
    expect((await robots()).sitemap).toBe('https://docs.dzvin.co/sitemap.xml')
    const docs = await sitemap()
    expect(docs).toHaveLength(87)
    for (const locale of ['uk', 'en', 'pl']) {
      for (const slug of publicDocSlugs) {
        expect(getPublicDoc(locale, slug)).toBeDefined()
        expect(docs.some((entry) => entry.url === 'https://docs.dzvin.co/' + locale + '/docs/' + slug)).toBe(true)
      }
      for (const audience of deckAudiences) {
        expect(getProductDeck(locale, audience)).toBeDefined()
        expect(docs.some((entry) => entry.url === 'https://docs.dzvin.co/' + locale + '/docs/decks/' + audience)).toBe(
          true
        )
      }
    }
    mockHeaders = new Map([
      ['host', 'www.dzvin.co'],
      ['x-forwarded-host', 'docs.dzvin.co'],
    ])
    expect((await robots()).sitemap).toBe('https://www.dzvin.co/sitemap.xml')
    const main = await sitemap()
    expect(main).toHaveLength(15)
    expect(main.every((entry) => entry.url.startsWith('https://www.dzvin.co/'))).toBe(true)
    expect(main.some((entry) => entry.url === 'https://www.dzvin.co/uk/faq')).toBe(true)
  })

  it('uses the original public hostname behind an internal target', () => {
    expect(docsDiscoveryHost('localhost:8080', 'docs.dzvin.co')).toBe(true)
    expect(docsDiscoveryHost('www.dzvin.co', 'docs.dzvin.co')).toBe(false)
    expect(docsDiscoveryHost('localhost:8080', 'docs.dzvin.co.evil.example')).toBe(false)
    expect(discoveryRobots(true).sitemap).toBe('https://docs.dzvin.co/sitemap.xml')
    expect(discoveryRobots(false).sitemap).toBe('https://www.dzvin.co/sitemap.xml')
  })

  it('lists only consumer acquisition pages on main site and docs/decks on docs host', () => {
    const main = discoverySitemap(false, ['personal'], ['investment'])
    const docs = discoverySitemap(true, ['personal'], ['investment'])
    expect(main).toHaveLength(15)
    expect(docs).toHaveLength(9)
    expect(main.every((entry) => entry.url.startsWith('https://www.dzvin.co/') && !entry.url.includes('/docs'))).toBe(
      true
    )
    expect(docs.every((entry) => /https:\/\/docs\.dzvin\.co\/(uk|en|pl)\/docs(?:\/|$)/.test(entry.url))).toBe(true)
    expect(main.map((entry) => entry.url)).toContain('https://www.dzvin.co/pl/faq')
    for (const list of [main, docs]) {
      const urls = new Set(list.map((entry) => entry.url))
      expect(
        list.every((entry) => Object.values(entry.alternates!.languages!).every((url) => urls.has(String(url))))
      ).toBe(true)
    }
  })
  it('keeps acquisition and documentation public but never index personal or authentication routes', () => {
    for (const path of ['/', '/uk/faq', '/pl/about', '/en/docs/personal', '/uk/privacy']) {
      expect(publicPageMayBeIndexed(path)).toBe(true)
    }
    for (const path of [
      '/en/my-day',
      '/uk/profile',
      '/pl/auth',
      '/en/refresh-session',
      '/uk/admin',
      '/api/anything',
      '/callback',
      '/en/unknown',
    ]) {
      expect(publicPageMayBeIndexed(path)).toBe(false)
    }
  })

  it('provides reciprocal doc and deck canonicals matching the index', () => {
    expect(docsAlternates('en', '/docs/decks/investment')).toEqual({
      canonical: 'https://docs.dzvin.co/en/docs/decks/investment',
      languages: {
        uk: 'https://docs.dzvin.co/uk/docs/decks/investment',
        en: 'https://docs.dzvin.co/en/docs/decks/investment',
        pl: 'https://docs.dzvin.co/pl/docs/decks/investment',
        'x-default': 'https://docs.dzvin.co/uk/docs/decks/investment',
      },
    })
  })
})
