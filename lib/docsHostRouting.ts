/**
 * A hostname-only documentation surface on the existing Dzvin Next.js deployment.
 * This is HTTP routing isolation, not a separate security/process boundary.
 */
export type DocsHostRoute =
  | { action: 'allow' }
  | { action: 'not-found' }
  | { action: 'redirect'; destination: string; mainSite?: boolean }

export const DOCS_HOST = 'docs.dzvin.co'
// The documentation host has no browser session endpoints by design.
export function isDocumentationBrowser(): boolean {
  return typeof window !== 'undefined' && window.location.hostname.toLowerCase() === DOCS_HOST
}

const publicHosts = new Set([DOCS_HOST, 'dzvin.co', 'www.dzvin.co'])

function normalizedHostname(value: string | null | undefined) {
  return (value ?? '').trim().toLowerCase().replace(/:\d+$/, '')
}

/** Railway can expose an internal Next URL. Accept only the known public hosts,
 * preferring the actual Host if present; never reflect forwarded values into a URL. */
export function dzvinPublicHostname(host: string | null, forwardedHost: string | null, fallback?: string) {
  const direct = normalizedHostname(host)
  const forwarded = normalizedHostname(forwardedHost)
  if (publicHosts.has(direct)) return direct
  if (publicHosts.has(forwarded)) return forwarded
  const next = normalizedHostname(fallback)
  return publicHosts.has(next) ? next : ''
}

export function getDocsHostRoute(
  hostname: string,
  pathname: string,
  preferredLocale: 'uk' | 'en' | 'pl'
): DocsHostRoute | null {
  if (hostname.toLowerCase() !== DOCS_HOST) return null

  if (pathname === '/' || pathname === '') {
    return { action: 'redirect', destination: `/${preferredLocale}/docs` }
  }

  const localeRoot = pathname.match(/^\/(uk|en|pl)\/?$/)
  if (localeRoot) {
    return { action: 'redirect', destination: `/${localeRoot[1]}/docs` }
  }

  if (pathname === '/docs' || pathname.startsWith('/docs/')) {
    return { action: 'redirect', destination: `/${preferredLocale}${pathname}` }
  }

  if (/^\/(uk|en|pl)\/docs(?:\/|$)/.test(pathname)) {
    return { action: 'allow' }
  }

  // Never expose same-project API or callback endpoints on docs hostname.
  if (pathname === '/api' || pathname.startsWith('/api/') || pathname === '/callback') {
    return { action: 'not-found' }
  }

  // Shared public header/footer links still resolve to the main website.
  return { action: 'redirect', destination: pathname, mainSite: true }
}
