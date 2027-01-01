import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'

import { discoveryRobots, docsDiscoveryHost } from '@/lib/seo/discoveryMetadata'

export default async function robots(): Promise<MetadataRoute.Robots> {
  const request = await headers()
  return discoveryRobots(docsDiscoveryHost(request.get('host'), request.get('x-forwarded-host')))
}
