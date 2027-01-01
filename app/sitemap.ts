import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'

import { publicDocSlugs } from '@/content/public-docs'
import { deckAudiences } from '@/content/public-docs/decks'
import { discoverySitemap, docsDiscoveryHost } from '@/lib/seo/discoveryMetadata'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const request = await headers()
  return discoverySitemap(
    docsDiscoveryHost(request.get('host'), request.get('x-forwarded-host')),
    publicDocSlugs,
    deckAudiences
  )
}
