/**
 * @jest-environment @edge-runtime/jest-environment
 */

import { NextRequest } from 'next/server'

import { AUTH_TOKEN_COOKIE } from '@/lib/auth/constants'

// Mock next-intl routing
jest.mock('@/i18n/routing', () => ({
  routing: {
    locales: ['en', 'uk', 'pl'],
    defaultLocale: 'uk',
  },
}))

const originalFetch = globalThis.fetch

const savedEnv = {
  NEXT_PUBLIC_ZITADEL_ISSUER: process.env.NEXT_PUBLIC_ZITADEL_ISSUER,
  NEXT_PUBLIC_ZITADEL_CLIENT_ID: process.env.NEXT_PUBLIC_ZITADEL_CLIENT_ID,
  ZITADEL_CLIENT_SECRET: process.env.ZITADEL_CLIENT_SECRET,
}

function makeTokenCookie(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    accessToken: 'valid-access-token',
    idToken: 'valid-id-token',
    refreshToken: 'valid-refresh-token',
    sessionRevision: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    expiresAt: Math.floor(Date.now() / 1000) + 3600, // 1 hour from now
    ...overrides,
  })
}

describe('Middleware Token-Based Auth', () => {
  let middleware: (req: NextRequest) => Promise<Response>
  let config: { matcher: string[] }

  beforeAll(() => {
    process.env.NEXT_PUBLIC_ZITADEL_ISSUER = 'https://test.zitadel.cloud'
    process.env.NEXT_PUBLIC_ZITADEL_CLIENT_ID = 'test-client-id'
    process.env.ZITADEL_CLIENT_SECRET = 'test-client-secret'
    const middlewareModule = require('@/proxy') as {
      proxy: (req: NextRequest) => Promise<Response>
      config: { matcher: string[] }
    }
    middleware = middlewareModule.proxy
    config = middlewareModule.config
  })

  afterAll(() => {
    process.env.NEXT_PUBLIC_ZITADEL_ISSUER = savedEnv.NEXT_PUBLIC_ZITADEL_ISSUER
    process.env.NEXT_PUBLIC_ZITADEL_CLIENT_ID = savedEnv.NEXT_PUBLIC_ZITADEL_CLIENT_ID
    process.env.ZITADEL_CLIENT_SECRET = savedEnv.ZITADEL_CLIENT_SECRET
  })

  beforeEach(() => {
    jest.clearAllMocks()
    globalThis.fetch = originalFetch
  })

  const createRequest = (
    pathname: string,
    cookieValue?: string,
    init?: ConstructorParameters<typeof NextRequest>[1]
  ) => {
    const req = new NextRequest(new URL(`http://localhost:3000${pathname}`), init)
    if (cookieValue) {
      req.cookies.set(AUTH_TOKEN_COOKIE, cookieValue)
    }
    return req
  }

  describe('Public discovery behind Railway', () => {
    const docsHeaders = { host: 'localhost:3000', 'x-forwarded-host': 'docs.dzvin.co' }

    it('sends docs root and locale root to localized documentation on the canonical host', async () => {
      for (const [pathname, destination] of [
        ['/', '/uk/docs'],
        ['/en', '/en/docs'],
        ['/docs/personal', '/uk/docs/personal'],
      ]) {
        const response = await middleware(createRequest(pathname, undefined, { headers: docsHeaders }))
        expect(response.status).toBe(307)
        expect(response.headers.get('location')).toBe('https://docs.dzvin.co' + destination)
      }
    })

    it('sends non-documentation links to the fixed main origin preserving path and search', async () => {
      const response = await middleware(createRequest('/pl/about?source=docs', undefined, { headers: docsHeaders }))
      expect(response.status).toBe(307)
      expect(response.headers.get('location')).toBe('https://www.dzvin.co/pl/about?source=docs')
    })

    it('keeps docs API and callback unavailable and does not trust a conflicting forwarded host over the main host', async () => {
      for (const pathname of ['/api/users', '/callback']) {
        const response = await middleware(createRequest(pathname, undefined, { headers: docsHeaders }))
        expect(response.status).toBe(404)
      }
      const main = await middleware(
        createRequest('/pl/about', undefined, {
          headers: { host: 'www.dzvin.co', 'x-forwarded-host': 'docs.dzvin.co' },
        })
      )
      expect(main.headers.get('location')).toBeNull()
    })

    it('uses explicit HTML language alternates without conflicting middleware Link headers', async () => {
      for (const pathname of ['/en/about', '/uk/faq', '/en/docs/personal']) {
        const response = await middleware(createRequest(pathname))
        expect(response.headers.get('link')).toBeNull()
      }
      const legal = await middleware(createRequest('/uk/privacy'))
      expect(legal.headers.get('link')).toContain('hreflang=')
    })

    it('noindexes auth and private routes without changing access; public content remains indexable', async () => {
      const privateRedirect = await middleware(createRequest('/uk/my-day'))
      expect(privateRedirect.headers.get('location')).toContain('/auth')
      expect(privateRedirect.headers.get('x-robots-tag')).toBe('noindex, nofollow')
      for (const pathname of ['/uk/auth', '/uk/my-day']) {
        const response = await middleware(createRequest(pathname, makeTokenCookie()))
        expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow')
      }
      for (const pathname of ['/pl/faq', '/en/about', '/uk/docs/personal']) {
        const response = await middleware(createRequest(pathname))
        expect(response.headers.get('x-robots-tag')).toBeNull()
      }
    })
  })

  describe('Unauthenticated access to protected routes', () => {
    it('should redirect to auth when no token cookie exists', async () => {
      const request = createRequest('/uk/my-day')
      const response = await middleware(request)

      expect(response.headers.get('location')).toContain('/auth')
    })

    it('should redirect to auth when token cookie is invalid JSON', async () => {
      const request = createRequest('/uk/my-day', 'not-valid-json')
      const response = await middleware(request)

      expect(response.headers.get('location')).toContain('/auth')
    })

    it('should redirect to auth when token cookie has no accessToken', async () => {
      const request = createRequest('/uk/my-day', JSON.stringify({ idToken: 'some-token' }))
      const response = await middleware(request)

      expect(response.headers.get('location')).toContain('/auth')
    })

    it('should redirect to auth when token cookie contains only whitespace tokens', async () => {
      const request = createRequest(
        '/uk/my-day',
        JSON.stringify({
          accessToken: '   ',
          idToken: '   ',
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
        })
      )
      const response = await middleware(request)

      expect(response.headers.get('location')).toContain('/auth')
    })
  })

  describe('Authenticated access', () => {
    it('should not redirect on protected route with valid token', async () => {
      const request = createRequest('/uk/my-day', makeTokenCookie())
      const response = await middleware(request)

      const location = response.headers.get('location')
      if (location) {
        expect(location).not.toContain('/auth')
        expect(location).not.toContain('/server-error')
      }
    })

    it('allows verified or rejected cookie holders to reach sign-in without an unverified redirect', async () => {
      const request = createRequest('/uk/auth', makeTokenCookie())
      const response = await middleware(request)

      expect(response.headers.get('location')).toBeNull()
      expect(response.headers.get('set-cookie') ?? '').not.toContain(`${AUTH_TOKEN_COOKIE}=`)
    })
  })

  it('allows sign-in with a rejected legacy cookie instead of redirecting in a loop', async () => {
    const request = createRequest('/uk/auth', makeTokenCookie({ sessionRevision: undefined }))
    const response = await middleware(request)

    expect(response.headers.get('location')).toBeNull()
    expect(response.headers.get('set-cookie') ?? '').not.toContain(`${AUTH_TOKEN_COOKIE}=`)
  })

  describe('Expired token handling', () => {
    it('should redirect to auth when token expired and no refresh token', async () => {
      const request = createRequest(
        '/uk/my-day',
        makeTokenCookie({
          expiresAt: Math.floor(Date.now() / 1000) - 3600, // expired 1 hour ago
          refreshToken: undefined,
        })
      )
      const response = await middleware(request)

      expect(response.headers.get('location')).toContain('/auth')
      expect(response.headers.get('set-cookie')).toBeNull()
    })

    it('should recover an expired session on the company selection page', async () => {
      const request = createRequest(
        '/uk/select-company?next=%2Fuk%2Fmy-day',
        makeTokenCookie({ expiresAt: Math.floor(Date.now() / 1000) - 5 })
      )
      const response = await middleware(request)
      const destination = new URL(response.headers.get('location') ?? 'http://localhost:3000')
      expect(destination.pathname).toBe('/uk/refresh-session')
      expect(destination.searchParams.get('returnTo')).toBe('/uk/select-company?next=%2Fuk%2Fmy-day')
    })

    it('should redirect expired protected requests to browser-coordinated recovery, never exchange from proxy', async () => {
      const fetchSpy = jest.fn()
      globalThis.fetch = fetchSpy
      const request = createRequest(
        '/uk/my-day?source=deep-link',
        makeTokenCookie({
          expiresAt: Math.floor(Date.now() / 1000) - 3600,
          refreshToken: 'valid-refresh-token',
        })
      )

      const response = await middleware(request)
      const target = new URL(response.headers.get('location') ?? 'http://localhost:3000')
      expect(target.pathname).toBe('/uk/refresh-session')
      expect(target.searchParams.get('returnTo')).toBe('/uk/my-day?source=deep-link')
      expect(response.headers.get('set-cookie')).toBeNull()
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('should render sign-in directly after failed recovery instead of a redirect loop', async () => {
      const request = createRequest('/uk/auth', makeTokenCookie({ expiresAt: Math.floor(Date.now() / 1000) - 3600 }))
      const response = await middleware(request)

      expect(response.headers.get('location')).toBeNull()
      expect(response.headers.get('set-cookie') ?? '').not.toContain(`${AUTH_TOKEN_COOKIE}=`)
    })

    it('should not force token refresh while visiting a public page', async () => {
      const request = createRequest('/uk/about', makeTokenCookie({ expiresAt: Math.floor(Date.now() / 1000) - 3600 }))
      const response = await middleware(request)

      expect(response.headers.get('location')).toBeNull()
    })

    it('should not loop while rendering the session recovery route with an expired cookie', async () => {
      const request = createRequest(
        '/uk/refresh-session?returnTo=%2Fuk%2Fmy-day',
        makeTokenCookie({ expiresAt: Math.floor(Date.now() / 1000) - 20 })
      )

      const response = await middleware(request)
      expect(response.headers.get('location')).toBeNull()
    })
  })

  describe('Public routes', () => {
    it('should redirect non-locale pages to the preferred locale', async () => {
      const request = createRequest('/about')
      const response = await middleware(request)

      expect(response.headers.get('location')).toContain('/uk/about')
    })

    it('should allow unauthenticated access to public routes', async () => {
      const request = createRequest('/uk/about')
      const response = await middleware(request)

      const location = response.headers.get('location')
      if (location) {
        expect(location).not.toContain('/auth')
      }
    })
  })

  describe('Security headers', () => {
    it('should set Content-Security-Policy on normal responses', async () => {
      const request = createRequest('/uk/my-day', makeTokenCookie())
      const response = await middleware(request)

      const csp = response.headers.get('Content-Security-Policy')
      expect(csp).toBeTruthy()
      expect(csp).toContain("default-src 'self'")
      expect(csp).toContain("frame-ancestors 'none'")
      expect(csp).toContain("object-src 'none'")
    })

    it('should set X-Frame-Options and X-Content-Type-Options', async () => {
      const request = createRequest('/uk/my-day', makeTokenCookie())
      const response = await middleware(request)

      expect(response.headers.get('X-Frame-Options')).toBe('DENY')
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
    })

    it('should set security headers on redirect responses', async () => {
      const request = createRequest('/uk/my-day') // no token → redirect
      const response = await middleware(request)

      expect(response.headers.get('location')).toContain('/auth')
      expect(response.headers.get('Content-Security-Policy')).toBeTruthy()
      expect(response.headers.get('X-Frame-Options')).toBe('DENY')
    })
  })

  describe('Callback route', () => {
    it('should pass through /callback without locale redirect', async () => {
      const request = createRequest('/callback?code=abc&state=xyz')
      const response = await middleware(request)

      const location = response.headers.get('location')
      expect(location).toBeNull()
    })
  })

  describe('API routes', () => {
    it('should reject oversized API requests before they reach the handler', async () => {
      const request = createRequest('/api/test', undefined, {
        method: 'POST',
        headers: new Headers({
          'content-length': '1000001',
        }),
      })
      const response = await middleware(request)

      expect(response.status).toBe(413)
      expect(await response.text()).toBe('Payload Too Large')
    })

    it('should pass through API routes without locale redirects', async () => {
      const request = createRequest('/api/test')
      const response = await middleware(request)

      expect(response.headers.get('location')).toBeNull()
      expect(response.headers.get('Content-Security-Policy')).toBeTruthy()
    })
  })

  describe('Middleware matcher', () => {
    it('should cover app pages and API routes', () => {
      expect(config.matcher).toEqual(['/api/:path*', '/((?!api|_next|_vercel|.*\\..*).*)'])
    })
  })
})
