import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { publicPageMetadata } from '@/lib/seo/publicPageMetadata'

import { FAQShowcase } from './FAQShowcase'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'pages.FAQ' })
  return publicPageMetadata({
    locale,
    path: '/faq',
    title: t('title') + ' | ' + (locale === 'uk' ? 'Дзвінко' : 'Dzvinco'),
    description: t('intro'),
  })
}

export default function FAQPage() {
  return <FAQShowcase />
}
