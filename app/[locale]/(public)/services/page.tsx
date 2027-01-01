import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { ServicesAudienceShowcase } from '@/app/[locale]/(public)/components/ServicesAudienceShowcase'
import { publicPageMetadata } from '@/lib/seo/publicPageMetadata'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'pages.Services' })
  return publicPageMetadata({ locale, path: '/services', title: t('hero.eyebrow'), description: t('hero.subtitle') })
}

export default function ServicesPage() {
  return <ServicesAudienceShowcase />
}
