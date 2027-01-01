import type { Metadata } from 'next'

export const PUBLIC_SITE_PATHS = ['/', '/services', '/about', '/faq', '/contacts'] as const
export type PublicPagePath = (typeof PUBLIC_SITE_PATHS)[number]

// Production serves the apex domain through a redirect to www; canonicals must point at the final URL.
export const PUBLIC_ORIGIN = 'https://www.dzvin.co'
export const SUPPORTED_LOCALES = ['uk', 'en', 'pl'] as const

function normalizedPublicPath(pathname: string): string {
  return pathname.replace(/^\/(uk|en|pl)(?=\/|$)/, '').replace(/\/+$/, '') || '/'
}

/** Pages with explicit canonical and hreflang metadata in their HTML. */
export function publicPageHasAlternates(pathname: string): boolean {
  const path = normalizedPublicPath(pathname)
  return PUBLIC_SITE_PATHS.some((publicPath) => publicPath === path) || path === '/docs' || path.startsWith('/docs/')
}

/** Index only the intentionally public pages, never a personal workspace or an auth route. */
export function publicPageMayBeIndexed(pathname: string): boolean {
  return (
    publicPageHasAlternates(pathname) || ['/privacy', '/terms', '/cookies'].includes(normalizedPublicPath(pathname))
  )
}

/**
 * Metadata for public acquisition routes.
 * Canonicals reflect i18n/routing.ts (`localePrefix: always`).
 * No user activity, health information or tracking is included.
 */
export function publicPageMetadata({
  locale,
  path,
  title,
  description,
}: {
  locale: string
  path: PublicPagePath
  title: string
  description: string
}): Metadata {
  const selectedLocale = SUPPORTED_LOCALES.find((supported) => supported === locale) ?? 'uk'
  const localizedPath = (language: (typeof SUPPORTED_LOCALES)[number]) => `/${language}${path === '/' ? '' : path}`
  const canonicalPath = localizedPath(selectedLocale)
  const canonicalUrl = new URL(canonicalPath, PUBLIC_ORIGIN).toString()

  return {
    metadataBase: new URL(PUBLIC_ORIGIN),
    title,
    description,
    alternates: {
      canonical: canonicalPath,
      languages: {
        uk: localizedPath('uk'),
        en: localizedPath('en'),
        pl: localizedPath('pl'),
        'x-default': localizedPath('uk'),
      },
    },
    openGraph: {
      type: 'website',
      siteName: selectedLocale === 'uk' ? 'Дзвінко' : 'Dzvinco',
      title,
      description,
      url: canonicalUrl,
      locale: selectedLocale === 'uk' ? 'uk_UA' : selectedLocale === 'pl' ? 'pl_PL' : 'en_US',
    },
  }
}
