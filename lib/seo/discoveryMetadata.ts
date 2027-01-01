import type { MetadataRoute } from 'next'

import { DOCS_HOST, dzvinPublicHostname } from '../docsHostRouting'

import { PUBLIC_ORIGIN, PUBLIC_SITE_PATHS, SUPPORTED_LOCALES } from './publicPageMetadata'

export const DOCS_ORIGIN = 'https://docs.dzvin.co'
const updated = new Date('2026-10-25T00:00:00Z')

export function docsDiscoveryHost(host: string | null, forwardedHost: string | null) {
  return dzvinPublicHostname(host, forwardedHost) === DOCS_HOST
}

export function discoveryRobots(docs: boolean): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Preserve the existing crawl exclusions for API/callback and sensitive company/research areas.
        disallow: [
          '/api/',
          '/callback',
          ...SUPPORTED_LOCALES.flatMap((locale) => [`/${locale}/company/`, `/${locale}/research/`]),
        ],
      },
    ],
    sitemap: (docs ? DOCS_ORIGIN : PUBLIC_ORIGIN) + '/sitemap.xml',
  }
}

export function docsAlternates(locale: string, path: string) {
  const localized = (lang: string) => `${DOCS_ORIGIN}/${lang}${path}`
  return {
    canonical: localized(locale),
    languages: {
      ...Object.fromEntries(SUPPORTED_LOCALES.map((lang) => [lang, localized(lang)])),
      'x-default': localized('uk'),
    },
  }
}

export function discoverySitemap(
  docs: boolean,
  docSlugs: readonly string[],
  deckAudiences: readonly string[]
): MetadataRoute.Sitemap {
  if (docs) {
    return SUPPORTED_LOCALES.flatMap((locale) =>
      [
        '/docs',
        ...docSlugs.map((slug) => '/docs/' + slug),
        ...deckAudiences.map((audience) => '/docs/decks/' + audience),
      ].map((path) => {
        const { canonical, languages } = docsAlternates(locale, path)
        return {
          url: canonical,
          alternates: { languages },
          lastModified: updated,
          changeFrequency: 'monthly' as const,
          priority: path === '/docs' ? 0.9 : path.startsWith('/docs/decks/') ? 0.8 : 0.7,
        }
      })
    )
  }
  return SUPPORTED_LOCALES.flatMap((locale) =>
    PUBLIC_SITE_PATHS.map((path) => {
      const url = (lang: string) => `${PUBLIC_ORIGIN}/${lang}${path === '/' ? '' : path}`
      return {
        url: url(locale),
        alternates: {
          languages: {
            ...Object.fromEntries(SUPPORTED_LOCALES.map((lang) => [lang, url(lang)])),
            'x-default': url('uk'),
          },
        },
        changeFrequency: 'monthly' as const,
        priority: 0.7,
      }
    })
  )
}
